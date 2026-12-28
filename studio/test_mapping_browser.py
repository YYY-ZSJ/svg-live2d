"""从空白配置一对多机关，在父骨和世界空间试摆并打键。"""
import tempfile
import unittest
from pathlib import Path

from observe import browser_for, open_page, sync_playwright
from rig_browser import canvas_point, fixture, saved_release, snapshot


def editor(browser, root, starter):
    fixture(root, "dial", starter=starter)
    p = open_page(browser, root / "editor.html", (1366, 896), False)
    p.set_default_timeout(4500)
    p.evaluate("void studio.seek(1.5)")
    p.get_by_text("参数形状、骨骼与附件", exact=True).click()
    p.get_by_label("建模类别").select_option("constraint")
    if not starter:
        p.get_by_label("建模条目").select_option("phase")
    panel = p.locator("[data-mapping]")
    panel.locator("summary").click()
    return p, panel


def state(p):
    return p.evaluate("""()=>{
        const r=studio.observe().modeling,f=r.mappings.phase;
        return [f.input.x,f.output.angle,f.output.scaleX,r.bones.lever[4]];
    }""")


class MappingTest(unittest.TestCase):
    def test_new(self):
        with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, browser_for(api) as browser:
            root = Path(tmp)
            p, panel = editor(browser, root, True)
            errors = []
            p.on("pageerror", lambda e: errors.append(str(e)))
            panel.locator("[name=id]").fill("phase")
            panel.locator("[name=source]").select_option("lever")
            panel.locator("[name=target]").select_option("dial")
            panel.locator("[data-add]").click()
            self.assertEqual(panel.locator("[name=to]").input_value(), "scaleX")
            panel.locator("[name=strength]").fill(".5")
            panel.locator("[data-add]").click()
            panel.locator("[data-drop]").click()
            self.assertEqual(panel.locator("[name=row] option").count(), 2)
            slide = panel.locator("[name=range]")
            slide.press("End")
            p.wait_for_function("studio.observe().modeling.mappings?.phase?.output.angle===180")
            self.assertEqual(state(p), [100, 180, 1.25, 332])
            panel.locator("[data-key]").scroll_into_view_if_needed()
            snapshot(p, "dial-map")
            slide.press("Home")
            p.wait_for_function("studio.observe().modeling.mappings?.phase?.output.angle===0")
            self.assertEqual(state(p), [0, 0, 1, 232])
            panel.locator("[data-back]").click()
            self.assertEqual(p.evaluate("studio.snapshot().revision"), 0)
            panel.locator("[name=value]").fill("75")
            panel.locator("[data-key]").click()
            p.wait_for_function("studio.snapshot().revision===1")
            self.assertEqual(state(p), [75, 135, 1.1875, 307])
            p.locator("#undo").click()
            self.assertFalse(p.evaluate("!!studio.observe().modeling.mappings"))
            self.assertEqual(p.evaluate("studio.observe().modeling.bones.lever[4]"), 282)
            p.locator("#redo").click()
            p.get_by_label("建模条目").select_option("phase")
            panel.locator("[name=row]").select_option("1")
            panel.locator("[name=strength]").fill(".8")
            panel.locator("[data-weight]").click()
            p.wait_for_function("studio.snapshot().revision===4")
            self.assertEqual(state(p), [75, 135, 1.3, 307])
            self.assertEqual(p.evaluate("studio.snapshot().rig.constraints.find(c=>c.id==='phase').mappings[1].mix"), .5)
            samples = [i / 60 for i in range(241)]
            expected = p.evaluate("ts=>ts.map(t=>studio.seek(t).modeling.mappings.phase)", samples)
            saved_release(p, root)
            actual = p.evaluate("""ts=>ts.map(t=>{
                svgLive2D.seek(t);return svgLive2D.actor.observe().modeling.mappings.phase;
            })""", samples)
            self.assertEqual(actual, expected)
            self.assertEqual(errors, [])

    def test_stage_drag(self):
        with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, browser_for(api) as browser:
            p, panel = editor(browser, Path(tmp), False)
            knob = p.locator("[data-map-handle]")
            knob.wait_for(state="visible")
            self.assertEqual(float(knob.get_attribute("cx")), 282)
            p.mouse.move(*canvas_point(p, [282, 160]))
            p.mouse.down()
            p.mouse.move(*canvas_point(p, [305, 133]), steps=9)
            p.wait_for_function("Math.abs(studio.observe().modeling.mappings.phase.input.x-73)<.2")
            p.mouse.move(*canvas_point(p, [348, 160]), steps=6)
            p.mouse.up()
            p.wait_for_function("studio.observe().modeling.mappings.phase.output.angle===180")
            self.assertEqual(state(p), [100, 180, 1.25, 332])
            self.assertEqual(p.evaluate("studio.snapshot().revision"), 0)
            snapshot(p, "dial-stage")
            panel.locator("summary").click()
            knob.wait_for(state="detached")
            self.assertEqual(state(p), [50, 90, 1.125, 282])
            panel.locator("summary").click()
            knob.wait_for(state="visible")
            p.get_by_label("建模条目").select_option("touch")
            knob.wait_for(state="detached")

    def test_world(self):
        with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, browser_for(api) as browser:
            p, panel = editor(browser, Path(tmp), False)
            panel.locator("[name=inputSpace]").select_option("world")
            for index in range(2):
                panel.locator("[name=row]").select_option(str(index))
                panel.locator("[name=a]").fill("232")
                panel.locator("[name=b]").fill("332")
            panel.locator("[name=value]").fill("252")
            panel.locator("[data-try]").click()
            self.assertEqual(state(p), [252, 36, 1.05, 252])
            panel.locator("[data-key]").click()
            self.assertEqual(state(p), [252, 36, 1.05, 252])
            self.assertEqual(p.evaluate("studio.snapshot().revision"), 1)
            p.locator("#undo").click()
            self.assertEqual(state(p), [50, 90, 1.125, 282])
            panel.locator("[name=b]").fill("0")
            panel.locator("[data-save]").click()
            self.assertIn("输入范围", panel.locator("output").inner_text())
            self.assertEqual(state(p), [50, 90, 1.125, 282])


if __name__ == "__main__":
    unittest.main()
