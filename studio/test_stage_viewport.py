"""离线编辑器画布导航、变形手柄、当前帧导出与窄屏状态。"""
import math
from pathlib import Path
import tempfile
import unittest

from observe import browser_for, open_page, pack, sync_playwright
from rig_browser import snapshot
from test_export_media import difference
from test_posed_path_handle import marker
from test_vector_handles_ui import fixture, image


def move(page, point, delta, button="left", cancel=False):
    page.mouse.move(*point)
    page.mouse.down(button=button)
    page.mouse.move(point[0]+delta[0], point[1]+delta[1], steps=6)
    if cancel:
        page.keyboard.press("Escape")
    page.mouse.up(button=button)


def center(box):
    return [box["x"]+box["width"]/2, box["y"]+box["height"]/2]


def focus_ratio(page):
    x, y = center(page.locator(".canvas").first.bounding_box())
    box = page.locator("#board").bounding_box()
    return [(x-box["x"])/box["width"], (y-box["y"])/box["height"]]


class StageViewport(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        file = root / "edit.html"
        pack(fixture(root), file, "editor")
        api = self.enterContext(sync_playwright())
        browser = self.enterContext(browser_for(api))
        self.p = p = open_page(browser, file, (1350, 872), False)
        p.set_default_timeout(5000)
        p.locator("#editMode").click()
        p.evaluate("async()=>{await studio.select('trim',0);studio.seek(.375)}")
        self.board = p.locator("#board")
        self.stage = p.locator(".canvas").first

    def test_pointer_and_source(self):
        p = self.p
        state = p.evaluate("studio.snapshot()")
        pixels = image(p, .375)
        x, y = marker(p)
        initial = self.board.bounding_box()
        diameter = p.locator("#handle").bounding_box()["width"]
        cursor = [round(x), round(y)]
        p.mouse.move(*cursor)
        p.mouse.wheel(0, -360)
        p.wait_for_function("document.querySelector('[data-view=fit]').textContent==='200%'")
        # Wheel events use whole CSS pixels. Check the exact material point beneath the cursor.
        enlarged = self.board.bounding_box()
        for k, coord in zip(["x", "y"], cursor):
            self.assertAlmostEqual(2*(coord-initial[k]), coord-enlarged[k], places=1)
        self.assertLess(abs(p.locator("#handle").bounding_box()["width"]-diameter), .1)
        before_pan = marker(p)
        move(p, before_pan, [75, -44], button="middle")
        point = marker(p)
        self.assertLess(math.dist(point, [before_pan[0]+75, before_pan[1]-44]), .2)
        p.get_by_role("button", name="平移工具").click()
        move(p, point, [47, -15], cancel=True)
        self.assertLess(math.dist(marker(p), point), .1)
        move(p, point, [13, 21])
        moved = marker(p)
        self.assertLess(math.dist(moved, [point[0]+13, point[1]+21]), .2)
        p.keyboard.press("Escape")
        self.assertEqual(p.evaluate("studio.getSelection()"), ["trim"])
        for _ in range(2):
            p.locator("[data-view=background]").click()
        self.assertEqual(self.board.get_attribute("data-paper"), "dark")
        self.assertEqual(p.evaluate("studio.snapshot()"), state)
        self.assertEqual(difference(pixels, image(p, .375))["max"], 0)
        move(p, moved, [25, -12])
        self.assertEqual(p.evaluate("studio.snapshot().revision"), state["revision"]+1)
        self.assertLess(math.dist(marker(p), [moved[0]+25, moved[1]-12]), .2)
        snapshot(p, "stage-drag")
        self.board.press("Control+z")
        self.assertLess(math.dist(marker(p), moved), .2)
        self.board.press("0")
        self.assertEqual(self.board.bounding_box(), initial)
        self.assertLess(math.dist(marker(p), [x, y]), .2)

    def test_focus_resize_and_shortcuts(self):
        p = self.p
        self.board.press("Shift+f")
        self.assertNotEqual(p.locator("[data-view=fit]").inner_text(), "100%")
        anchor = focus_ratio(p)
        self.board.press("t")
        p.wait_for_function("!!document.querySelector('.motion-sheet.sheet-wide[open]')")
        self.assertLess(math.dist(anchor, focus_ratio(p)), .0002)
        self.board.press("t")
        p.wait_for_function("!document.querySelector('.motion-sheet[open]')")
        self.assertLess(math.dist(anchor, focus_ratio(p)), .0002)
        p.locator("#search").fill("a")
        p.locator("#search").press("h")
        p.locator("#search").press("0")
        self.assertEqual(p.locator("#search").input_value(), "ah0")
        self.assertFalse(p.locator(".canvas").first.evaluate("n=>n.classList.contains('hand')"))
        for width in (1512, 1024, 822, 780, 560, 390, 320):
            p.set_viewport_size({"width": width, "height": 754})
            self.assertLess(math.dist(anchor, focus_ratio(p)), .0004)
            self.assertTrue(p.locator(".stage-bar").evaluate("n=>n.scrollWidth<=n.clientWidth"))
            if width >= 780:
                self.assertTrue(p.locator("#viewLabel").is_visible())
        self.board.press("h")
        p.evaluate("studio.load(studio.snapshot())")
        self.assertEqual(p.locator("[data-view=fit]").inner_text(), "100%")
        self.assertEqual(p.locator("[data-view=hand]").get_attribute("aria-pressed"), "false")
        self.assertLess(math.dist([.5, .5], focus_ratio(p)), .0002)


if __name__ == "__main__":
    unittest.main()
