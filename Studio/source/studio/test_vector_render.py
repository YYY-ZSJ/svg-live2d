"""Real Chromium cascade and source-history regression. Run from studio with python -m unittest test_vector_render."""
import io
import json
import tempfile
import unittest
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import browser_for, open_page, pack, screenshot

SOURCE = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 70 10">
<style>.shared{fill:#008800}.priority{fill:#aa7700 !important}</style>
<g id="par" fill="#ff00ff">
<path id="direct" fill="#880000" d="M0 0h10v10H0z"/>
<rect id="inline" x="10" width="10" height="10" style="stroke:none;fill:#008888"/>
<rect id="classed" class="shared" x="20" width="10" height="10"/>
<rect id="priority" class="priority" x="30" width="10" height="10"/>
<rect id="inherited" x="40" width="10" height="10"/>
<rect id="sibling" class="shared" x="50" width="10" height="10"/>
<rect id="inlinePriority" style="fill:#aa99ff !important" class="priority" x="60" width="10" height="10"/>
</g></svg>"""


def swatches(page):
    image = Image.open(io.BytesIO(screenshot(page))).convert("RGB")
    return [image.getpixel((x, 5)) for x in range(5, 70, 10)]


class VectorRenderTests(unittest.TestCase):
    def test_edit_nonpath_via_dedicated_panel(self):
        with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, browser_for(api) as browser:
            root = Path(tmp)
            src = root / "ui.svg"
            src.write_text(SOURCE, encoding="utf-8")
            project, html = root / "doc.json", root / "editor.html"
            project.write_text(json.dumps(import_project(src)), encoding="utf-8")
            pack(project, html, "editor")
            page = open_page(browser, html, (1320, 880), capture=False)
            page.get_by_text("SVG 对象与资源", exact=True).click()
            page.get_by_label("查找对象 ID 或类型").fill("classed")
            page.get_by_label("对象", exact=True).select_option("classed")
            page.get_by_text("外观与属性", exact=True).click()
            page.get_by_label("呈现值").fill("#123456")
            page.get_by_role("button", name="应用样式", exact=True).click()
            self.assertEqual(page.locator("#board #classed").evaluate("el=>getComputedStyle(el).fill"), "rgb(18, 52, 86)")
            self.assertEqual(page.locator("#board #sibling").evaluate("el=>getComputedStyle(el).fill"), "rgb(0, 136, 0)")

    def test_appearance_history_and_offline_player(self):
        with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, browser_for(api) as browser:
            tmp = Path(tmp)
            source = tmp / "cascade.svg"
            source.write_text(SOURCE, encoding="utf-8")
            project, editor = tmp / "input.json", tmp / "editor.html"
            project.write_text(json.dumps(import_project(source)), encoding="utf-8")
            pack(project, editor, "editor")
            page = open_page(browser, editor, (70, 10))
            original = swatches(page)
            self.assertEqual(original, [(136, 0, 0), (0, 136, 136), (0, 136, 0), (170, 119, 0),
                                        (255, 0, 255), (0, 136, 0), (170, 153, 255)])
            targets = ["direct", "inline", "classed", "priority", "inherited", "inlinePriority"]
            page.evaluate("""ids=>studio.dispatch({op:'batch',commands:ids.map(id=>({
                op:'style',id,name:'fill',value:'#123456'}))})""", targets)
            changed = [(18, 52, 86)] * 5 + [original[5], (18, 52, 86)]
            self.assertEqual(swatches(page), changed)
            with page.expect_download() as download:
                page.locator("#save").evaluate("el=>el.click()")
            saved = tmp / "saved.json"
            download.value.save_as(saved)
            player = tmp / "player.html"
            pack(saved, player, "player")
            reopened = open_page(browser, player, (70, 10))
            reopened.evaluate("studio.seek(1.5)")
            self.assertEqual(swatches(reopened), changed)
            restored_editor = tmp / "restored-editor.html"
            pack(saved, restored_editor, "editor")
            restored = open_page(browser, restored_editor, (70, 10))
            restored.evaluate("studio.dispatch({op:'undo'})")
            self.assertEqual(swatches(restored), original)
            restored.evaluate("studio.dispatch({op:'redo'})")
            self.assertEqual(swatches(restored), changed)

    def test_object_commands_render_material_copy_and_local_transform(self):
        with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, browser_for(api) as browser:
            tmp = Path(tmp)
            src = tmp / "objects.svg"
            src.write_text("""<svg id="root" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 40">
            <g id="actor" transform="translate(4 5)"><defs><linearGradient id="ink"><stop offset="0" stop-color="red"/>
            <stop offset="1" stop-color="blue"/></linearGradient><clipPath id="window"><circle id="circle" r="8" cx="10" cy="10"/></clipPath>
            <mask id="alpha"><rect id="reveal" width="20" height="20" fill="white"/></mask></defs>
            <path id="face" d="M0 0H20V20H0Z" fill="url(#ink)" clip-path="url(#window)" mask="url(#alpha)"/></g>
            <g id="new-parent" transform="scale(1.5)"/></svg>""", encoding="utf-8")
            project, html = tmp / "p.json", tmp / "p.html"
            project.write_text(json.dumps(import_project(src)), encoding="utf-8")
            pack(project, html, "editor")
            page = open_page(browser, html, (64, 40))
            initial = screenshot(page)
            page.evaluate("""studio.dispatch({op:'batch',commands:[
              {op:'duplicate',id:'actor',newId:'duplicate'},
              {op:'transform',id:'duplicate',value:'translate(30 5)'}]})""")
            duplicated = screenshot(page)
            get_pixel = lambda png, x, y: Image.open(io.BytesIO(png)).convert("RGB").getpixel((x, y))
            self.assertEqual(get_pixel(duplicated, 14, 15), get_pixel(duplicated, 40, 15))
            self.assertNotEqual(get_pixel(initial, 40, 15), get_pixel(duplicated, 40, 15))
            page.evaluate("studio.dispatch({op:'reparent',id:'face-copy',parent:'new-parent'})")
            self.assertEqual(duplicated, screenshot(page))
            page.evaluate("studio.dispatch({op:'gradient-stop',id:'ink-copy',action:'set',index:0,color:'lime'})")
            painted = screenshot(page)
            self.assertNotEqual(get_pixel(painted, 40, 15), get_pixel(duplicated, 40, 15))
            self.assertEqual(get_pixel(painted, 14, 15), get_pixel(duplicated, 14, 15))


if __name__ == "__main__":
    unittest.main()
