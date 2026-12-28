"""核对旋转的圆、椭圆眼白在 SVG 和 WebGL 下的半闭、闭合和侧视。"""
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

import numpy as np
from PIL import Image

from observe import HERE
from test_batch_browser import INIT, compare, FLAGS, sync_playwright

SOURCE = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 160">
<g id="eyeL" transform="translate(80 80) rotate(-12)">
 <ellipse id="rimL" rx="50" ry="30" fill="#871f1f"/>
 <ellipse id="whiteL" rx="45" ry="24" fill="white"/>
 <circle id="irisL" r="19" fill="#152dcc"/>
 <circle id="lightL" cx="5" cy="-7" r="4" fill="#fff"/>
</g>
<g id="eyeR" transform="translate(240 80) rotate(9)">
 <circle id="whiteR" r="29" fill="white"/>
 <circle id="irisR" r="19" fill="#152dcc"/>
 <circle id="lightR" cx="5" cy="-7" r="4" fill="#fff"/>
</g></svg>"""
MOTION = {
    "head": {"eyes": {
        "eyeL": {"white": "whiteL", "rim": "rimL", "iris": "irisL", "light": "lightL"},
        "R": {"white": "whiteR", "iris": "irisR", "light": "lightR"},
    }, "gaze": [36, 10]},
    "timeline": {"duration": 2, "loop": False},
    "keys": {"params": {
        "blink": [[0, 0], [.25, .5], [.5, 1], [.75, .5], [1, 0], [2, 0]],
        "gazeX": [[0, 0], [1, 0], [1.25, .5], [1.5, 1], [1.75, -1], [2, 0]],
    }},
}


def eyes_page(out):
    (out / "eyes.svg").write_text(SOURCE, encoding="utf8")
    for args in [
        ["ai", "eyes.svg", "do", json.dumps(MOTION), "--brief", "--out", "test.json"],
        ["sdk", "test.json", "sdk"],
    ]:
        subprocess.check_output(["node", HERE / "cli.mjs", *args], cwd=out)
    return (out / "sdk/index.html").as_uri()


def pixels(out, index, backend):
    with Image.open(out / f"oval-{index}-{backend}.png") as png:
        return np.asarray(png.convert("RGBA"), dtype=np.int16)


def iris_count(eye):
    return np.count_nonzero((eye[:, :, 2] - eye[:, :, 0] > 64) & (eye[:, :, 3] > 127))


class EyeShapeTest(unittest.TestCase):
    def test_blink_and_gaze(self):
        with tempfile.TemporaryDirectory() as temp, sync_playwright() as api, \
                api.chromium.launch(channel="chrome", args=FLAGS) as browser:
            out = Path(temp)
            page = browser.new_page(viewport={"width": 640, "height": 320}, offline=True)
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.goto(eyes_page(out))
            page.wait_for_function("!!window.svgLive2D")
            page.evaluate(INIT, 1)
            for i in range(9):
                state = page.evaluate("dt=>frame(dt,'')", .25 if i else 0)
                self.assertFalse(state["errors"], state["errors"])
                self.assertTrue(state["stats"]["sharedEyes"])
                diff = compare(page, f"oval-{i}", out)
                self.assertLess(diff["mae"], 1)
                self.assertLess(diff["strong"], .005)
            self.assertEqual(page.evaluate("done()"), 0)
            self.assertFalse(errors, errors)
            for backend in ("svg", "gl"):
                with self.subTest(backend=backend):
                    self.check_eyes(out, backend)

    def check_eyes(self, out, backend):
        opened = pixels(out, 0, backend)
        for i in (4, 8):
            np.testing.assert_array_equal(pixels(out, i, backend), opened)
        self.assertFalse(np.any(pixels(out, 2, backend)[:, :, 3] > 0))
        # 左眼带独立深红眼眶，半眨时仍有上下两条弧线。
        half = pixels(out, 1, backend)[:, :320]
        rim = (half[:, :, 0] - half[:, :, 1] > 60) & (half[:, :, 3] > 127)
        rows = np.flatnonzero(rim[:, 160])
        self.assertGreater(len(rows), 3)
        self.assertGreater(rows[-1] - rows[0], 40)
        for i in (1, 3, 6, 7):
            for full, part in zip(np.hsplit(opened, 2), np.hsplit(pixels(out, i, backend), 2)):
                self.assertGreater(iris_count(part), 0)
                self.assertLess(iris_count(part), iris_count(full) * .85)
                # 虹膜越过眼眶后不能露在眼白轮廓之外。
                if i in (6, 7):
                    self.assertFalse(np.any((part[:, :, 3] > 127) & (full[:, :, 3] == 0)))


if __name__ == "__main__":
    unittest.main()
