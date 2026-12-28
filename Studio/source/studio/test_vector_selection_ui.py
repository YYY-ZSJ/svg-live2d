"""Drive source-canvas marquee and real document transactions across two transformed groups."""
import json
import tempfile
import unittest
from pathlib import Path
from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import browser_for, open_page, pack

SOURCE = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 120">
<g id="scaled" transform="translate(12 4) scale(2 1.5)"><rect id="a" x="2" y="4" width="8" height="12" fill="red"/></g>
<g id="turned" transform="translate(100 25) rotate(90)"><path id="b" d="M0 0h18v12h-18Z" fill="blue"/></g>
<circle id="c" cx="165" cy="86" r="5" fill="green"/>
</svg>"""

def screen(page, x, y):
    return page.evaluate("([x,y])=>{const m=document.querySelector('#drawing svg').getScreenCTM(),p=new DOMPoint(x,y).matrixTransform(m);return [p.x,p.y]}",[x,y])

def bounds(page):
    return page.evaluate("""()=>{
      const root=document.querySelector('#drawing svg'),inv=root.getScreenCTM().inverse();
      return ['a','b','c'].map(id=>{
        const el=root.getElementById(id),b=el.getBBox(),m=inv.multiply(el.getScreenCTM());
        const pts=[[b.x,b.y],[b.x+b.width,b.y],[b.x,b.y+b.height],[b.x+b.width,b.y+b.height]].map(p=>new DOMPoint(...p).matrixTransform(m));
        return [Math.min(...pts.map(p=>p.x)),Math.min(...pts.map(p=>p.y)),Math.max(...pts.map(p=>p.x)),Math.max(...pts.map(p=>p.y))].map(v=>Math.round(v*1e4)/1e4);
      });}""")

class VectorSelectionTests(unittest.TestCase):
    def test_source_marquee_alignment_reopen_player_undo(self):
        with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
            work=Path(tmp);source=work/"art.svg";source.write_text(SOURCE,encoding="utf8")
            initial=work/"initial.json";initial.write_text(json.dumps(import_project(source)),encoding="utf8")
            html=work/"editor.html";pack(initial,html,"editor")
            page=open_page(browser,html,(1380,850),False)
            original=page.evaluate("studio.source()")
            page.get_by_text("SVG 对象与资源",exact=True).click()
            page.get_by_text("多选与对齐",exact=True).click()
            page.get_by_role("button",name="在画布上框选").click()
            start=screen(page,103,47);end=screen(page,12,4)
            page.mouse.move(*start);page.mouse.down();page.mouse.move(*end,steps=8);page.mouse.up()
            members=page.get_by_label("多选对象")
            self.assertEqual(set(members.text_content().split("、")),{"a","b"})
            page.keyboard.down("Shift");page.mouse.click(*screen(page,165,86));page.keyboard.up("Shift")
            self.assertEqual(set(members.text_content().split("、")),{"a","b","c"})
            page.keyboard.down("Alt");page.mouse.click(*screen(page,165,86));page.keyboard.up("Alt")
            self.assertEqual(set(members.text_content().split("、")),{"a","b"})
            page.get_by_role("button",name="结束画布框选").click()
            page.get_by_role("button",name="对齐所选").click()
            aligned=bounds(page)
            self.assertEqual(aligned,[[16,10,32,28],[16,25,28,43],[160,81,170,91]])
            page.get_by_label("水平位移").fill("7");page.get_by_label("垂直位移").fill("-2")
            page.get_by_role("button",name="移动所选").click()
            final=bounds(page)
            self.assertEqual(final,[[23,8,39,26],[23,23,35,41],[160,81,170,91]])
            with page.expect_download() as download:
                page.locator("#save").evaluate("b=>b.click()")
            saved=work/"saved.json";download.value.save_as(saved)
            page.close()
            pack(saved,html,"editor");editor=open_page(browser,html,(1380,850),False)
            self.assertEqual(bounds(editor),final)
            editor.get_by_text("SVG 对象与资源",exact=True).click();editor.get_by_text("多选与对齐",exact=True).click()
            self.assertEqual(set(editor.get_by_label("多选对象").text_content().split("、")),{"a","b"})
            editor.locator("#undo").click();self.assertEqual(bounds(editor),aligned)
            editor.locator("#undo").click();self.assertEqual(editor.evaluate("studio.source()"),original)
            editor.locator("#redo").click();editor.locator("#redo").click()
            self.assertEqual(bounds(editor),final)
            pack(saved,html,"player");player=open_page(browser,html,(1380,850),False)
            player.evaluate("studio.seek(1)");self.assertEqual(bounds(player),final)

if __name__=="__main__":
    unittest.main()
