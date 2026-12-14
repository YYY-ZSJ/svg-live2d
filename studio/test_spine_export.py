"""通过离线编辑器下载 Spine 双版本，验证采样区间、原始贴图和独立网格。"""
import json
import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile

from observe import HERE, browser_for, open_page, pack, sync_playwright
from export_media import export


class SpineExportTest(unittest.TestCase):
    def test_offline_editor(self):
        project = HERE / "examples/export-evidence/sleeve.svgrig.json"
        with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, browser_for(api) as browser:
            html = Path(tmp) / "editor.html"
            pack(project, html, "editor")
            page = open_page(browser, html, (1250, 820), False)
            original = page.evaluate("studio.snapshot()")
            panel = page.locator("details").filter(has=page.locator('[data-ex="save"]'))
            panel.locator("summary").click()

            def field(key):
                return panel.locator(f'[data-ex="{key}"]')

            def download(mode):
                field("format").select_option(mode)
                self.assertEqual(field("spine").is_visible(), mode.startswith("spine-"))
                with page.expect_download() as result:
                    field("save").click()
                if mode.startswith("spine-"):
                    self.assertTrue(result.value.suggested_filename.endswith("." + mode + ".zip"))
                return ZipFile(result.value.path())

            field("format").select_option("png-sequence")
            for key, value in dict(start=".25", end=".75", fps="8", w="192", h="144").items():
                field(key).fill(value)
            field("endFrame").set_checked(True)
            with download("png-sequence") as seq, download("spine-frames") as frames:
                manifest = json.loads(frames.read("manifest.json"))
                self.assertEqual(manifest["start"], .25)
                self.assertEqual(manifest["duration"], .625)
                self.assertEqual([f["time"] for f in manifest["frames"]], [0, .125, .25, .375, .5])
                for frame in json.loads(seq.read("frames.json"))["frames"]:
                    self.assertEqual(frames.read("images/" + frame["name"]), seq.read(frame["name"]))
            with download("spine-rig") as rig:
                meta = json.loads(rig.read("manifest.json"))
                self.assertEqual(meta["duration"], .625)
                self.assertEqual([l["target"] for l in meta["layers"] if l["mesh"]], ["cloth"])
                data = json.loads(rig.read("skeleton.json"))
                self.assertGreaterEqual(len(data["slots"]), 2)
                self.assertTrue(data["animations"]["animation"]["attachments"]["default"])
            self.assertEqual(page.evaluate("studio.snapshot().source"), original["source"])
            self.assertEqual(page.evaluate("studio.snapshot().revision"), original["revision"])

    def test_export_shortcut(self):
        project = HERE / "examples/export-evidence/sleeve.svgrig.json"
        with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, browser_for(api) as browser:
            html = Path(tmp) / "editor.html"
            pack(project, html, "editor")
            page = open_page(browser, html, (1250, 820), False)
            page.locator("#openExport").click()
            self.assertEqual(page.locator('[data-ex=format]').input_value(), "spine-frames")
            page.locator('[data-format=spine-rig]').click()
            page.locator('[data-ex=fps]').fill("8")
            self.assertIn("8 帧", page.locator('[data-ex=estimate]').inner_text())
            for width in (768, 375, 320):
                page.set_viewport_size({"width": width, "height": 720})
                self.assertTrue(page.evaluate("document.documentElement.scrollWidth===innerWidth"))
                self.assertTrue(page.locator('[data-ex=save]').is_visible())
            with page.expect_download() as result:
                page.locator('[data-ex=save]').click()
            self.assertTrue(result.value.suggested_filename.endswith(".spine-rig.zip"))
            page.keyboard.press("Escape")
            page.locator("#toolSearch").fill("Spine")
            page.locator("#toolSearch").press("Enter")
            self.assertTrue(page.locator('[data-ex=format]').is_visible())
            pack(project, html, "player")
            page.reload()
            self.assertFalse(page.locator("#openExport").is_visible())

    def test_packed_player(self):
        with tempfile.TemporaryDirectory() as tmp:
            html = Path(tmp) / "player.html"
            pack(HERE / "examples/chain-evidence/chain.svgrig.json", html)
            dest = Path(tmp) / "rig.zip"
            export(html, dest, {"format": "spine-rig", "fps": 12})
            with ZipFile(dest) as rig:
                data = json.loads(rig.read("skeleton.json"))
                self.assertEqual([b["parent"] for b in data["bones"] if b["name"] == "limb-2"], ["limb-1"])
                self.assertEqual(len(json.loads(rig.read("manifest.json"))["frames"]), 24)

    def test_flattened_media_guards(self):
        source = HERE / "examples/creation-evidence/stilg4r.mp4"
        with tempfile.TemporaryDirectory() as tmp:
            dest = Path(tmp) / "output.zip"
            with self.assertRaisesRegex(ValueError, "原始骨骼"):
                export(source, dest, {"format": "spine-rig"})
            with self.assertRaisesRegex(ValueError, "源尺寸"):
                export(source, dest, {"format": "spine-frames", "fps": 1})
            self.assertFalse(dest.exists())


if __name__ == "__main__":
    unittest.main()
