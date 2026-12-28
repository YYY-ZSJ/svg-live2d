"""金羽踏板课例，实测选择、对帧、试摆和交付。"""
import tempfile
import unittest
from pathlib import Path

from observe import browser_for, open_page, pack, sync_playwright
from rig_browser import canvas_point, fixture, saved_release, snapshot

PNG = """async t=>{
    const b=await studio.exportMedia({format:'png',width:776,height:640,time:t});
    return [...new Uint8Array(await crypto.subtle.digest('SHA-256',await b.arrayBuffer()))];
}"""
SAMPLE = """times=>times.map(t=>{
  const r=window.studio?studio.seek(t):(svgLive2D.seek(t),svgLive2D.actor.observe());
  const {bones,contacts,properties}=r.modeling;
  const lids=window.studio?document.querySelector('#drawing #lids'):svgLive2D.actor.svg.getElementById('lids');
  const eye=lids.getBoundingClientRect().height,root=lids.ownerSVGElement.getScreenCTM();
  return [bones.front,bones.wrist,contacts['pin-1'],properties.bones?.wrist?.angle,r.pose.blink,
          Math.round(eye/Math.hypot(root.c,root.d)*1000)];
})"""


def editor(browser, root):
    fixture(root, "step")
    p = open_page(browser, root / "editor.html", (1366, 928), False)
    p.set_default_timeout(5400)
    p.evaluate("void studio.seek(.625)")
    panel = p.get_by_text("洋葱皮、骨端轨迹与声音对帧", exact=True).locator("..")
    panel.locator(":scope > summary").click()
    panel.locator("[data-bone]").select_option("front")
    panel.locator("[data-from]").fill(".375")
    panel.locator("[data-to]").fill(".875")
    panel.locator("[data-local-x]").fill("0")
    panel.locator("[data-local-y]").fill("64")
    pane = panel.locator("details[data-contact]")
    pane.locator("summary").click()
    pane.locator("[name=move]").select_option("hip")
    pane.locator("[name=fade]").fill("3")
    return p, panel, pane


class StepTest(unittest.TestCase):
    def test_contact(self):
        with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, browser_for(api) as b:
            root = Path(tmp)
            p, panel, c = editor(b, root)
            errors = []
            p.on("pageerror", lambda e: errors.append(str(e)))
            orig = p.evaluate("studio.snapshot().revision")
            c.locator("[data-pick-point]").click()
            p.mouse.click(*canvas_point(p, [178, 246]))
            for name, expected in [("x", 0), ("y", 64)]:
                field = panel.locator(f"[data-local-{name}]")
                self.assertAlmostEqual(float(field.input_value()), expected, delta=.9)
                field.fill(str(expected))
            c.locator("[data-measure]").click()
            self.assertIn("最大偏移 17.088", c.locator("output").inner_text())
            p.evaluate("void studio.seek(.8)")
            c.locator("[data-jump]").click()
            self.assertEqual(p.evaluate("studio.snapshot().workspace.time"), .625)
            base = p.evaluate(PNG, .625)
            panel.locator("[data-isolate]").check()
            panel.locator("[data-ghost]").click()
            self.assertEqual(p.locator("[data-onion] #frontBoot:visible").count(), 4)
            self.assertEqual(p.locator("[data-onion] #rearBoot:visible").count(), 0)
            self.assertEqual(p.evaluate(PNG, .625), base)
            snapshot(p, "before")
            panel.locator("[data-clear]").click()
            self.assertEqual(p.locator("[data-contact-trace],[data-onion]").count(), 0)
            self.assertEqual(p.evaluate(PNG, .625), base)
            c.locator("[data-trial]").click()
            self.assertIn("17.088 → 0.000", c.locator("output").inner_text())
            self.assertEqual(p.evaluate("studio.snapshot().revision"), orig)
            fixed = p.evaluate(PNG, .625)
            self.assertNotEqual(base, fixed)
            snapshot(p, "trial")
            c.locator("[data-return]").click()
            self.assertEqual(p.evaluate(PNG, .625), base)
            c.locator("[data-trial]").click()
            p.keyboard.press("Escape")
            self.assertTrue(c.locator("[data-commit]").is_disabled())
            self.assertEqual(p.locator("[data-contact-trace]").count(), 0)
            c.locator("[data-trial]").click()
            c.locator("[data-commit]").click()
            self.assertEqual(p.evaluate("studio.snapshot().revision"), orig + 1)
            self.assertEqual(p.evaluate(PNG, .625), fixed)
            p.locator("#undo").click()
            self.assertEqual(p.evaluate(PNG, .625), base)
            p.locator("#redo").click()
            self.assertEqual(p.evaluate(PNG, .625), fixed)
            self.align_wave(p, panel)
            self.verify_saved(p, root, fixed)
            self.assertEqual(errors, [])

    def align_wave(self, p, panel):
        wave = panel.locator("canvas")
        width = wave.bounding_box()["width"]
        wave.click(position=dict(x=.78*width, y=15))
        self.assertAlmostEqual(p.evaluate("studio.snapshot().workspace.time"), .765, delta=.004)
        wave.click(position=dict(x=.252*width, y=15), modifiers=["Shift"])
        self.assertEqual(p.evaluate("studio.snapshot().workspace.time"), .5)
        panel.locator("[data-peak]").click()
        event = p.evaluate("studio.snapshot().animation.events[0]")
        self.assertEqual(event, {"id": "step", "name": "踏板", "time": .5, "payload": {"side": "front"}})
        self.assertEqual(panel.locator("[data-event-mark]").evaluate("e=>e.style.left"), "25%")
        snapshot(p, "wave")
        p.evaluate("window.hits=[];addEventListener('studio-motion-event',e=>hits.push(e.detail.name))")
        panel.locator("[data-loop]").click()
        p.wait_for_function("hits.length>=2")
        panel.locator("[data-stop]").click()
        self.assertEqual(p.evaluate("hits.slice(0,2)"), ["踏板", "踏板"])
        self.assertFalse(p.evaluate("studio.audioState().enabled"))

    def verify_saved(self, p, root, fixed):
        times = [i/120 for i in range(241)]
        frames = p.evaluate(SAMPLE, times)
        self.assertGreater(max(row[3] or 0 for row in frames), 23)
        self.assertEqual(frames[120][3], 16)
        self.assertLess(frames[120][5], .25 * frames[60][5])
        for t, row in zip(times, frames):
            if .375 <= t <= .875:
                self.assertAlmostEqual(row[2]["error"], 0)
            self.assertTrue(0 <= row[4] <= 1)
        saved = saved_release(p, root)
        release = p.evaluate(SAMPLE, times)
        for expected, actual in zip(frames, release):
            self.assertEqual(expected[:5], actual[:5])
            self.assertAlmostEqual(expected[5], actual[5], delta=1)
        p.evaluate("svgLive2D.dispose()")
        pack(saved, root / "reopen.html", "editor")
        p.goto((root / "reopen.html").as_uri())
        p.wait_for_function("!!window.studio")
        self.assertEqual(p.evaluate(SAMPLE, times), frames)
        self.assertEqual(p.evaluate(PNG, .625), fixed)
        self.assertEqual(p.locator("[data-onion],[data-contact-trace]").count(), 0)

    def test_isolate_tiles(self):
        with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, browser_for(api) as b:
            p, panel, c = editor(b, Path(tmp))
            panel.locator("[data-part]").fill("sleeve")
            panel.locator("[data-ghost]").click()
            self.assertEqual(p.locator("[data-onion] #helmet:visible").count(), 0)
            self.assertEqual(p.locator("[data-onion] [data-model-surface=sleeve]:visible").count(), 4)
            self.assertGreater(p.locator("[data-onion] [data-model-triangle]:visible").count(), 4)
            panel.locator(":scope > summary").click()
            p.wait_for_selector("[data-onion]", state="detached")


if __name__ == "__main__":
    unittest.main()
