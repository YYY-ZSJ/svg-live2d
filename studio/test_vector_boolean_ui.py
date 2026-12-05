"""Compare the three operations with independently rasterized native Chromium input masks."""
import io
import json
import tempfile
import unittest
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter
from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import browser_for, open_page, pack, screenshot

ART = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 130">
<style>.donut {fill-rule:evenodd}</style>
<g id="tilted" transform="translate(17 11) rotate(7) scale(1.06 .86)">
<path id="shell" class="donut" fill="#000" d="M2 2 H98 V43 H69 V95 H2 Z M16 16 H50 V48 H16 Z"/></g>
<g id="wrist" transform="translate(37 -4) rotate(-8 40 45)">
<path id="stripe" fill="#000" d="M5 33 C16 9 38 49 59 13 Q86 -1 89 37 L87 100 C65 71 56 125 27 83 Z"/></g></svg>"""

def mark(page):
    pixels = np.asarray(Image.open(io.BytesIO(screenshot(page))).convert("RGB"))
    return pixels.max(axis=2) < 128

def dilate(mask):
    return np.asarray(Image.fromarray(mask.astype("uint8") * 255).filter(ImageFilter.MaxFilter(3))) > 0

class BooleanUITests(unittest.TestCase):
    def test_computed_winding_preview_commit_reopen_and_native_masks(self):
        with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, browser_for(api) as browser:
            work=Path(tmp)
            svg=work/"original.svg";svg.write_text(ART,encoding="utf8")
            project=work/"original.json";project.write_text(json.dumps(import_project(svg)),encoding="utf8")
            player_html=work/"player.html";editor_html=work/"editor.html"
            pack(project,player_html,"player");pack(project,editor_html,"editor")
            size=(360,260);native=open_page(browser,player_html,size,True)
            def isolate(id_):
                native.evaluate("""id=>{const s=document.querySelector('#drawing svg');
                    for(const x of ['shell','stripe'])s.getElementById(x).style.display=x===id?'inline':'none';}""",id_)
                return mark(native)
            a,b=isolate("shell"),isolate("stripe");native.close()
            self.assertGreater(np.sum(a & b),1000)
            for op,reference in (("union",a|b),("intersection",a&b),("difference",a&~b)):
                with self.subTest(operation=op):
                    edit=open_page(browser,editor_html,(1320,820),False)
                    edit.context.set_offline(True);edit.reload();edit.wait_for_function("!!window.studio");edit.evaluate("studio.pause()")
                    original=edit.evaluate("studio.source()")
                    edit.evaluate("studio.setSelection(['shell','stripe'])")
                    edit.get_by_text("SVG 对象与资源",exact=True).click()
                    edit.get_by_text("路径布尔运算",exact=True).click()
                    edit.get_by_label("区域运算").select_option(op)
                    edit.get_by_label("曲线容差（根坐标）").fill("0.05")
                    edit.get_by_role("button",name="预览轮廓运算").click()
                    edit.wait_for_function("!document.querySelector('#drawing svg').getElementById('stripe')",timeout=5000)
                    self.assertEqual(edit.evaluate("studio.source()"),original)
                    edit.get_by_role("button",name="退出轮廓预览").click()
                    self.assertTrue(edit.evaluate("!!document.querySelector('#drawing svg').getElementById('stripe')"))
                    edit.get_by_role("button",name="应用轮廓运算").click()
                    record=edit.evaluate("studio.snapshot().provenance.pathBooleans[0]")
                    self.assertEqual([o["fillRule"] for o in record["operands"]],["evenodd","nonzero"])
                    self.assertEqual(edit.evaluate("studio.getSelection()"),["shell"])
                    applied=edit.evaluate("studio.source()")
                    edit.locator("#undo").click();self.assertEqual(edit.evaluate("studio.source()"),original)
                    edit.locator("#redo").click();self.assertEqual(edit.evaluate("studio.source()"),applied)
                    edit.evaluate("studio.dispatch({op:'path.split',id:'shell',segment:1,t:.4})")
                    edited=edit.evaluate("studio.source()");self.assertNotEqual(edited,applied)
                    with edit.expect_download() as download:edit.locator("#save").evaluate("b=>b.click()")
                    saved=work/(op+".json");download.value.save_as(saved);edit.close()
                    restored_html=work/("reopen-"+op+".html");pack(saved,restored_html,"editor")
                    reopened=open_page(browser,restored_html,(1000,800),False)
                    self.assertEqual(reopened.evaluate("studio.source()"),edited)
                    reopened.locator("#undo").click();self.assertEqual(reopened.evaluate("studio.source()"),applied)
                    reopened.locator("#undo").click();self.assertEqual(reopened.evaluate("studio.source()"),original);reopened.close()
                    pack(saved,player_html,"player");player=open_page(browser,player_html,size,True)
                    actual=mark(player);player.close()
                    outside=int(np.sum((reference & ~dilate(actual))|(actual & ~dilate(reference))))
                    print(json.dumps({"operation":op,"nativeFilled":int(reference.sum()),"outputFilled":int(actual.sum()),
                                      "differentThresholdPixels":int((reference^actual).sum()),"beyondOnePixel":outside,
                                      "resultRings":record["outputRings"],"resultVertices":record["outputVertices"]}))
                    self.assertEqual(outside,0)
                    self.assertLess((reference^actual).sum()/reference.sum(),.01)

if __name__=="__main__":
    unittest.main()
