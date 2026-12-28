"""实际操作主轴 IK 过渡、试摆、分时开关、拖动和保存重开。"""
import math
import tempfile
import unittest
from pathlib import Path

from observe import browser_for, open_page, sync_playwright
from rig_browser import fixture, saved_release, snapshot, canvas_point

TOUCH = "studio.observe().modeling.ik.touch.final"
BASE = "studio.snapshot().rig.constraints.find(c=>c.id==='touch')"
KEYS = "studio.observe().modeling.properties.constraints.touch"


def editor(browser, root, unkeyed=False, fps=24):
    fixture(root, "dial", unkeyed=unkeyed)
    p = open_page(browser, root / "editor.html", (1420, 920), False)
    p.set_default_timeout(5000)
    if fps != 24:
        sheet = p.locator(".motion-sheet")
        sheet.locator("summary").first.click()
        sheet.locator("[data-fps]").fill(str(fps))
        sheet.locator("[data-fps]").press("Tab")
        sheet.locator("summary").first.click()
    p.evaluate("void studio.seek(.5)")
    p.get_by_text("参数形状、骨骼与附件", exact=True).click()
    p.get_by_label("建模类别").select_option("constraint")
    p.get_by_label("建模条目").select_option("touch")
    panel = p.locator("details[data-ik]")
    panel.locator("summary").click()
    p.locator("[data-ik-target]").wait_for(state="visible")
    return p, panel


def drag(p, to):
    start = p.evaluate(TOUCH + ".target")
    p.mouse.move(*canvas_point(p, start))
    p.mouse.down()
    p.mouse.move(*canvas_point(p, to), steps=12)
    p.wait_for_function("x=>Math.abs(" + TOUCH + ".target[0]-x)<.1", arg=to[0])


class IKTest(unittest.TestCase):
    def test_animated_anisotropic_ik(self):
        with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, browser_for(api) as browser:
            root = Path(tmp)
            p, _ = editor(browser, root)
            p.evaluate("""() => studio.dispatch({op:'batch',commands:[
              ['scaleX',.79,1.42],['scaleY',1.16,.68],['shear',-12,18]
            ].map(([channel,a,b])=>({op:'property-set',id:channel,value:{
              kind:'bone',target:'arm',channel,keys:[[0,1.5],[.75,a,'smooth'],[2,b,'smooth'],[3.25,a],[4,1.5]]
            }}))})""")
            times = [i / 120 for i in range(90, 391)]
            poses = p.evaluate("ts=>ts.map(t=>studio.seek(t).modeling.ik.touch.final)", times)
            self.assertLess(max(pose['error'] for pose in poses), 1e-7)
            p.evaluate("studio.seek(1.8)")
            snapshot(p, 'touch-affine')
            saved_release(p, root)
            actual = p.evaluate("""ts=>ts.map(t=>{
              svgLive2D.seek(t);return svgLive2D.actor.observe().modeling.ik.touch.final;
            })""", times)
            self.assertEqual(actual, poses)

    def test_axial_switch(self):
        with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, browser_for(api) as browser:
            p, panel = editor(browser, Path(tmp), unkeyed=True)
            solver = panel.get_by_label("双骨求解方式")
            self.assertEqual(solver.input_value(), "joint")
            solver.select_option("axis")
            self.assertTrue(panel.locator("[data-axial]").is_visible())
            panel.locator("[data-mix]").fill("1")
            panel.locator("[data-softness]").fill("24")
            panel.locator("[data-save]").click()
            p.wait_for_function("studio.snapshot().revision===1")
            self.assertEqual(p.evaluate(BASE + ".solver"), "axis")
            p.evaluate("studio.seek(2)")
            self.assertGreater(p.evaluate(TOUCH + ".error"), 2)
            panel.locator("[data-keyed]").check()
            self.assertTrue(solver.is_disabled())
            p.locator("#undo").click()
            self.assertIsNone(p.evaluate(BASE + ".solver"))

    def test_ramp(self):
        with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, browser_for(api) as browser:
            p, panel = editor(browser, Path(tmp), unkeyed=True, fps=30)
            base = p.evaluate(BASE)
            self.assertFalse(panel.locator("[data-keyed]").is_checked())
            panel.locator("[data-keyed]").check()
            self.assertIn("0.700 s", panel.locator("[data-clock]").inner_text())
            panel.locator("[data-enter]").click()
            p.wait_for_function("studio.snapshot().revision===1")
            p.evaluate("void studio.seek(.6)")
            self.assertAlmostEqual(float(panel.locator("[data-mix]").input_value()), .5)
            p.evaluate("void studio.seek(.7)")
            self.assertLess(p.evaluate(TOUCH + ".error"), 1e-8)
            p.evaluate("void studio.seek(3.25)")
            panel.locator("[data-leave]").click()
            p.wait_for_function("studio.snapshot().revision===2")
            p.evaluate("void studio.seek(3.45)")
            self.assertEqual(p.evaluate(KEYS + ".mix"), 0)
            self.assertEqual(p.evaluate(BASE), base)
            p.locator("#undo").click()
            self.assertEqual(p.evaluate(KEYS + ".mix"), 1)
            p.locator("#undo").click()
            self.assertFalse(p.evaluate("!!" + KEYS))

    def test_drag(self):
        with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, browser_for(api) as browser:
            p, panel = editor(browser, Path(tmp))
            errors = []
            p.on("pageerror", lambda e: errors.append(str(e)))
            self.assertTrue(panel.locator("[data-keyed]").is_checked())
            p.evaluate("void studio.seek(1.5)")
            base = p.evaluate(BASE)
            drag(p, [296, 144])
            self.assertEqual(p.evaluate("studio.snapshot().revision"), 0)
            p.keyboard.press("Escape")
            p.mouse.up()
            p.wait_for_function(TOUCH + ".target[0]===282")
            self.assertEqual(p.evaluate("studio.snapshot().revision"), 0)
            drag(p, [300, 184])
            snapshot(p, "touch-drag")
            p.mouse.up()
            p.wait_for_function("studio.snapshot().revision===1")
            xy = lambda: [float(panel.locator("[data-" + k + "]").input_value()) for k in ["x", "y"]]
            self.assertLess(math.dist(xy(), [18, 24]), .1)
            self.assertEqual(p.evaluate(BASE), base)
            p.evaluate("void studio.seek(2)")
            panel.locator("[data-x]").fill("0")
            panel.locator("[data-y]").fill("-4")
            panel.locator("[data-point]").click()
            p.wait_for_function("studio.snapshot().revision===2")
            p.evaluate("void studio.seek(1.75)")
            self.assertLess(math.dist(xy(), [9, 10]), .1)
            marker = p.locator("[data-ik-target]")
            screen = [float(marker.get_attribute(k)) for k in ["cx", "cy"]]
            self.assertLess(math.dist(screen, p.evaluate(TOUCH + ".target")), 1e-6)
            p.locator("#undo").click()
            p.locator("#undo").click()
            self.assertEqual(xy(), [0, 0])
            self.assertEqual(p.evaluate(BASE), base)
            self.assertEqual(errors, [])

    def test_soft_and_stretch(self):
        with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, browser_for(api) as browser:
            root = Path(tmp)
            p, panel = editor(browser, root)
            base = p.evaluate(BASE)
            p.evaluate("void studio.seek(2)")
            panel.locator("[data-stretch]").uncheck()
            panel.locator("[data-softness]").fill("32")
            panel.locator("[data-try]").click()
            # Static shoulder is at (170,148), handle at (332,160). Two links of 70 and 72.
            distance, length, soft = math.hypot(162, 12), 142, 32
            expected = distance - length + soft * math.exp(-(distance - length + soft) / soft)
            self.assertAlmostEqual(p.evaluate(TOUCH + ".error"), expected, places=8)
            self.assertEqual(p.evaluate("studio.snapshot().revision"), 0)
            snapshot(p, "touch-soft")
            panel.locator("[data-save]").click()
            p.wait_for_function("studio.snapshot().revision===1")
            p.evaluate("void studio.seek(2.125)")
            panel.locator("[data-stretch]").check()
            panel.locator("[data-save]").click()
            p.wait_for_function("studio.snapshot().revision===2")
            self.assertLess(p.evaluate(TOUCH + ".error"), 1e-8)
            self.assertEqual(p.evaluate(BASE), base)
            snapshot(p, "touch-reach")
            times = [i / 120 for i in range(481)]
            poses = p.evaluate("ts=>ts.map(t=>studio.seek(t).modeling.ik.touch.final)", times)
            for i in range(240, 255):
                self.assertAlmostEqual(poses[i]["error"], expected, places=8)
            self.assertLess(poses[255]["error"], 1e-8)
            saved_release(p, root)
            actual = p.evaluate("""ts=>ts.map(t=>{
                svgLive2D.seek(t);return svgLive2D.actor.observe().modeling.ik.touch.final;
            })""", times)
            self.assertEqual(actual, poses)


if __name__ == "__main__":
    unittest.main()
