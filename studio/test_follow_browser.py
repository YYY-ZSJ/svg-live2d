"""用已有钟楼控制骨验证跟随、匹配、主轴、撤销与离线发行。"""
import tempfile
import unittest
from pathlib import Path

from observe import browser_for, open_page, sync_playwright
from rig_browser import fixture, saved_release, snapshot


class FollowTest(unittest.TestCase):
    def test_follow(self):
        with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, browser_for(api) as browser:
            root = Path(tmp)
            fixture(root, "dial", starter=True)
            p = open_page(browser, root / "editor.html", (1366, 896), False)
            errors = []
            p.on("pageerror", lambda e: errors.append(str(e)))
            p.set_default_timeout(5000)
            p.evaluate("void studio.seek(1.5)")
            p.get_by_text("参数形状、骨骼与附件", exact=True).click()
            p.get_by_label("建模类别").select_option("constraint")
            panel = p.locator("[data-follow]")
            panel.locator("summary").click()
            panel.locator("[name=id]").fill("aim")
            panel.locator("[name=from]").select_option("lever")
            panel.locator("[name=target]").select_option("dial")
            panel.locator("[data-add]").click()
            self.assertEqual(panel.locator("[name=target]").count(), 2)
            panel.locator("[data-targets] button").last.click()
            panel.locator("[data-match]").click()
            p.wait_for_function("!!studio.observe().modeling.follows?.aim")
            self.assertEqual(p.evaluate("studio.observe().modeling.bones.dial.slice(4)"), [388, 116])
            self.assertEqual(float(panel.locator("[name=dx]").input_value()), 106)
            panel.locator("[name=dx]").fill("100")
            panel.locator("[data-slide=x]").focus()
            p.keyboard.press("Home")
            p.wait_for_function("studio.observe().modeling.bones.dial[4]===394")
            self.assertEqual(p.evaluate("studio.snapshot().revision"), 0)
            panel.locator("[data-reset]").click()
            self.assertFalse(p.evaluate("!!studio.observe().modeling.follows"))
            panel.locator("[data-save]").click()
            p.wait_for_function("studio.snapshot().revision===1")
            self.assertEqual(p.evaluate("studio.observe().modeling.bones.dial[4]"), 394)
            panel.locator("[name=axis]").select_option("x")
            panel.locator("[name=x]").fill("0.5")
            panel.locator("[data-key]").click()
            p.wait_for_function("studio.snapshot().revision===2")
            self.assertEqual(p.evaluate("studio.observe().modeling.bones.dial[4]"), 385)
            self.assertEqual(p.evaluate("studio.snapshot().rig.constraints.at(-1).mixes.x"), -1)
            panel.locator("[data-read]").click()
            self.assertEqual(panel.locator("[name=x]").input_value(), "0.5")
            snapshot(p, "aim")
            panel.locator("[data-slide=x]").focus()
            p.keyboard.press("End")
            p.wait_for_function("studio.observe().modeling.bones.dial[4]===382")
            panel.locator("[data-reset]").click()
            self.assertEqual(p.evaluate("studio.observe().modeling.bones.dial[4]"), 385)
            self.assertEqual(p.evaluate("studio.snapshot().revision"), 2)
            p.locator("#undo").click()
            self.assertEqual(p.evaluate("studio.observe().modeling.bones.dial[4]"), 394)
            p.locator("#redo").click()
            times = [i / 60 for i in range(241)]
            expected = p.evaluate("ts=>ts.map(t=>studio.seek(t).modeling.bones.dial)", times)
            saved_release(p, root)
            actual = p.evaluate("""ts=>ts.map(t=>{
                svgLive2D.seek(t);return svgLive2D.actor.observe().modeling.bones.dial;
            })""", times)
            self.assertEqual(expected, actual)
            self.assertEqual(errors, [])


if __name__ == "__main__":
    unittest.main()
