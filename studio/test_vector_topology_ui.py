"""Select a curve in the editor, split it, and compare native Chrome geometry and rendered coverage."""
import io
import json
import tempfile
import unittest
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter
from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import HERE, browser_for, open_page, pack

ART = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 190 100"><g transform="translate(4 2)">
<path id="lock" d="M8 58 c14 -60 38 8 52 -20 s18 38 32 13 a8 3 41 1 0 38 7 q12 3 32 -9 t13 5" fill="none" stroke="#213c58" stroke-width="2"/>
</g></svg>"""

def profile(page):
    return np.array(page.evaluate("""()=>{
      const p=document.querySelector('#drawing svg').getElementById('lock'),d=p.getTotalLength();
      return Array.from({length:301},(_,i)=>{const q=p.getPointAtLength(d*i/300);return [q.x,q.y];});}"""))

def pixels(page):
    return np.asarray(Image.open(io.BytesIO(page.locator("#drawing").screenshot(animations="disabled"))).convert("RGB"))

def silhouette_error(a,b):
    def mask(im):
        return Image.fromarray(np.asarray((im.min(axis=2)<175)*255,dtype=np.uint8))
    ma,mb=mask(a),mask(b)
    return int(np.count_nonzero(np.asarray(ma)>np.asarray(mb.filter(ImageFilter.MaxFilter(3))))+
               np.count_nonzero(np.asarray(mb)>np.asarray(ma.filter(ImageFilter.MaxFilter(3)))))

class TopologyUITests(unittest.TestCase):
    def test_break_and_shift_click_to_join_in_the_diagram(self):
        with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
            work=Path(tmp);source=work/"s.svg";source.write_text(ART,encoding="utf8")
            project=work/"s.json";project.write_text(json.dumps(import_project(source)),encoding="utf8")
            html=work/"s.html";pack(project,html,"editor");page=open_page(browser,html,(1320,820),False)
            original=page.evaluate("studio.source()");before=profile(page)
            page.get_by_text("SVG 对象与资源",exact=True).click();page.get_by_text("路径节点与分段",exact=True).click()
            page.get_by_label("所选路径段").select_option("2")
            page.get_by_role("button",name="从所选节点断开").click()
            broken=page.evaluate("studio.source()");self.assertNotEqual(broken,original)
            page.get_by_label("接合的另一端").select_option("0")
            page.locator('svg[aria-label="路径分段画布"] circle[data-node="3"]').click(modifiers=["Shift"])
            self.assertEqual(page.get_by_label("接合的另一端").input_value(),"3")
            page.get_by_role("button",name="接合两个端点").click()
            self.assertLess(np.linalg.norm(profile(page)-before,axis=1).max(),.02)
            joined=page.evaluate("studio.source()")
            with page.expect_download() as download:page.locator("#save").evaluate("b=>b.click()")
            saved=work/"saved.json";download.value.save_as(saved);page.close()
            pack(saved,html,"editor");again=open_page(browser,html,(1320,820),False)
            self.assertEqual(again.evaluate("studio.source()"),joined)
            again.locator("#undo").click();self.assertEqual(again.evaluate("studio.source()"),broken)
            again.locator("#undo").click();self.assertEqual(again.evaluate("studio.source()"),original)
            again.close();pack(saved,html,"player");player=open_page(browser,html,(1320,820),False)
            self.assertLess(np.linalg.norm(profile(player)-before,axis=1).max(),.02)

    def test_old_mouse_binding_requires_explicit_checkbox_and_replays_after_undo(self):
        with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
            html=Path(tmp)/"mouse.html";pack(HERE/"examples/mouse-head.svgrig.json",html,"editor")
            page=open_page(browser,html,(1320,820),False)
            old=page.evaluate("studio.snapshot().revision")
            page.evaluate("studio.select(studio.snapshot().rig.eyes[0].aperture)")
            page.get_by_text("SVG 对象与资源",exact=True).click();page.get_by_text("路径节点与分段",exact=True).click()
            page.get_by_role("button",name="在标记处分割").click()
            page.wait_for_function("document.getElementById('msg').textContent.includes('binding.rebind')")
            self.assertEqual(page.evaluate("studio.snapshot().revision"),old)
            page.get_by_label("同时重绑引用该路径旧节点的眼睑与发束").check()
            page.get_by_role("button",name="在标记处分割").click()
            self.assertEqual(page.evaluate("studio.snapshot().revision"),old+1)
            self.assertTrue(page.evaluate("!!studio.snapshot().rig.eyes[0].anchors"))
            page.evaluate("studio.seek(1.4)");page.locator("#undo").click()
            self.assertFalse(page.evaluate("!!studio.snapshot().rig.eyes[0].anchors"))
            page.locator("#redo").click();page.evaluate("studio.seek(1.4)")
            self.assertTrue(page.evaluate("!!studio.snapshot().rig.eyes[0].anchors"))

    def test_split_curves_through_direct_editor_and_reopen(self):
        with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
            work=Path(tmp);source=work/"vector.svg";source.write_text(ART,encoding="utf8")
            project=work/"source.json";project.write_text(json.dumps(import_project(source)),encoding="utf8")
            html=work/"editor.html";pack(project,html,"editor");page=open_page(browser,html,(1320,820),False)
            original=page.evaluate("studio.source()");before=profile(page)
            page.get_by_text("SVG 对象与资源",exact=True).click();page.get_by_text("路径节点与分段",exact=True).click()
            # Clicking an arc or cubic selects both the source segment and a marked parameter.
            def click_segment(number,fraction):
                curve=page.locator('svg[aria-label="路径分段画布"] [data-index="'+str(number)+'"] path').first
                xy=curve.evaluate("(p,f)=>{const q=p.getPointAtLength(f*p.getTotalLength()).matrixTransform(p.getScreenCTM());return [q.x,q.y]}",fraction)
                page.mouse.click(*xy)
                self.assertEqual(page.get_by_label("所选路径段").input_value(),str(number))
            page.get_by_label("所选路径段").scroll_into_view_if_needed()
            initial_image=pixels(page)
            click_segment(1,.41);page.get_by_role("button",name="在标记处分割").click()
            click_segment(4,.3);page.get_by_role("button",name="在标记处分割").click()
            self.assertEqual(page.evaluate("studio.snapshot().history.cursor"),2)
            difference=float(np.linalg.norm(profile(page)-before,axis=1).max())
            self.assertLess(difference,.15)
            final_pixels=pixels(page);outside=silhouette_error(initial_image,final_pixels)
            self.assertEqual(outside,0)
            print(json.dumps({"arcLengthSamples":301,"maxChromiumDistance":difference,"coverageBeyondOneDevicePixel":outside}))
            divided=page.evaluate("studio.source()")
            page.get_by_role("button",name="闭合此子路径").click()
            closed=page.evaluate("studio.source()");self.assertNotEqual(divided,closed)
            page.get_by_role("button",name="打开此子路径").click();self.assertEqual(page.evaluate("studio.source()"),divided)
            page.get_by_role("button",name="删除所选端点").click()
            self.assertNotEqual(page.evaluate("studio.source()"),divided)
            page.locator("#undo").click();self.assertEqual(page.evaluate("studio.source()"),divided)
            with page.expect_download() as download:page.locator("#save").evaluate("b=>b.click()")
            saved=work/"saved.json";download.value.save_as(saved);page.close()
            pack(saved,html,"editor");reopened=open_page(browser,html,(1320,820),False)
            self.assertEqual(reopened.evaluate("studio.source()"),divided)
            for _ in range(4):reopened.locator("#undo").click()
            self.assertEqual(reopened.evaluate("studio.source()"),original)
            for _ in range(4):reopened.locator("#redo").click()
            self.assertEqual(reopened.evaluate("studio.source()"),divided)
            pack(saved,html,"player");player=open_page(browser,html,(1320,820),False)
            self.assertLess(np.linalg.norm(profile(player)-before,axis=1).max(),.15)

if __name__=="__main__":
    unittest.main()
