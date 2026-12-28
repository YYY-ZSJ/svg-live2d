"""从无滑块工程拖动手腕试摆、写一帧、撤销，重开发行页核对。"""
import tempfile
import unittest
from pathlib import Path

from observe import browser_for, open_page, sync_playwright
from rig_browser import fixture, saved_release, snapshot


def control_panel(page):
    page.get_by_text("参数形状、骨骼与附件", exact=True).click()
    page.get_by_label("建模类别").select_option("slider")
    panel = page.locator("fieldset[data-slider]")
    panel.locator("[name=id]").fill("charge-up")
    panel.locator("[name=clip]").select_option("power-up")
    panel.locator("[name=source]").select_option("bone")
    assert not panel.locator("[name=parameter]").is_visible()
    assert not page.get_by_label("建模命令", exact=True).is_visible()
    panel.locator("[name=bone]").select_option("wrist")
    panel.locator("[name=channel]").select_option("angle")
    panel.locator("[name=start]").fill("-24")
    panel.locator("[name=end]").fill("28")
    return panel


def check_state(page):
    return page.evaluate("""()=>{
        const {modeling:r,pose}=studio.observe();
        return [r.sliders['charge-up'].value,r.slots.weapon,pose.charge,r.properties.deforms.sleeve];
    }""")


def reopen(page, folder, samples):
    saved_release(page, folder)
    return page.evaluate("""ts=>ts.map(t=>{
        svgLive2D.seek(t);
        const {modeling:r,pose}=svgLive2D.actor.observe();
        return [r.sliders['charge-up'].value,r.slots.weapon,pose.charge,r.properties.deforms.sleeve];
    })""", samples)


class TestSlider(unittest.TestCase):
    def test_exit(self):
        with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, browser_for(api) as browser:
            root = Path(tmp)
            fixture(root, "grip", starter=True)
            p = open_page(browser, root / "editor.html", (1280, 800), False)
            panel = control_panel(p)
            panel.locator("summary").click()
            panel.locator("[name=mode]").select_option("add")
            panel.locator("[name=from]").fill(".75")
            panel.locator("[name=to]").fill(".25")
            panel.locator("[name=loop]").check()
            panel.locator("[name=value]").fill("28")
            panel.locator("[data-try]").click()
            self.assertEqual(check_state(p)[:3], [28, "gold", .25])
            section = p.get_by_text("参数形状、骨骼与附件", exact=True)
            section.click()
            p.wait_for_function("!studio.observe().modeling.sliders", timeout=3000)
            section.click()
            panel.locator("[data-try]").click()
            p.get_by_label("建模类别").select_option("skeleton")
            self.assertFalse(p.evaluate("!!studio.observe().modeling.sliders"))
            self.assertEqual(p.evaluate("studio.snapshot().revision"), 0)
            p.get_by_label("建模类别").select_option("slider")
            panel.locator("[data-try]").click()
            p.evaluate("void studio.previewCommand({op:'pose',values:{bias:.3}})")
            section.click()
            p.wait_for_timeout(75)
            self.assertEqual(p.evaluate("studio.observe().pose.bias"), .3)

    def test_wrist(self):
        with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, browser_for(api) as browser:
            root = Path(tmp)
            fixture(root, "grip", starter=True)
            p = open_page(browser, root / "editor.html", (1320, 960), False)
            errors = []
            p.on("pageerror", lambda e: errors.append(str(e)[:180]))
            p.evaluate("studio.seek(.8)")
            panel = control_panel(p)
            key = panel.locator("[data-key]")
            key.scroll_into_view_if_needed()
            snapshot(p, "bind")
            control = panel.locator("[name=preview]")
            control.press("End")
            p.wait_for_function("studio.observe().modeling.sliders?.['charge-up']?.value===28", timeout=5000)
            end = check_state(p)
            self.assertEqual(end[:3], [28, "ice", 1])
            self.assertTrue(any(abs(y) > .1 for _, y in end[3]))
            snapshot(p, "strong")
            control.press("Home")
            p.wait_for_function("studio.observe().pose.charge===0")
            start = check_state(p)
            self.assertEqual(start[:3], [-24, "gold", 0])
            self.assertTrue(all(x == y == 0 for x, y in start[3]))
            snapshot(p, "relax")
            self.assertEqual(p.evaluate("studio.snapshot().revision"), 0)
            panel.locator("[data-back]").click()
            self.assertFalse(p.evaluate("!!studio.observe().modeling.sliders"))
            panel.locator("[name=value]").fill("28")
            key.click()
            p.wait_for_function("studio.snapshot().revision===1")
            self.assertEqual(check_state(p), end)
            wrist = "studio.snapshot().animation.propertyTracks.find(t=>t.id==='wrist').keys[1]"
            self.assertEqual(p.evaluate(wrist), [.8, 24, "smooth"])
            p.locator("#undo").click()
            self.assertEqual(p.evaluate(wrist), [.8, 0, "smooth"])
            self.assertFalse(p.evaluate("!!studio.snapshot().rig.sliders?.length"))
            p.locator("#redo").click()
            times = [i / 60 for i in range(193)]
            expected = []
            for t in times:
                p.evaluate("t=>void studio.seek(t)", t)
                expected.append(check_state(p))
            self.assertEqual(reopen(p, root, times), expected)
            self.assertEqual(errors, [])


if __name__ == "__main__":
    unittest.main()
