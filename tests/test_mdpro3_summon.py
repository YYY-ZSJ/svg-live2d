"""对解压出的公开包试跑，不读取开发者的用户级 Skill 和游戏库。"""

import importlib.util
import json
import shutil
import subprocess
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
HAS_VIDEO = all(shutil.which(c) for c in ("ffmpeg", "ffprobe")) and importlib.util.find_spec("PIL")


class SummonPackage(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        temp = TemporaryDirectory(prefix="召唤 测试 ")
        cls.addClassCleanup(temp.cleanup)
        cls.out = Path(temp.name)
        subprocess.run([sys.executable, ROOT / "toolkit/package_summon.py", "--out", cls.out], check=True)
        with ZipFile(cls.out / "mdpro3-summon.zip") as archive:
            cls.names = archive.namelist()
            archive.extractall(cls.out)
        cls.skill = cls.out / "mdpro3-summon"

    def cli(self, script, *args, ok=True):
        result = subprocess.run(
            [sys.executable, "-E", "-X", "utf8", self.skill / "scripts" / script, *args],
            cwd=self.out,
            check=False,
            capture_output=True,
            text=True,
            encoding="utf8",
            timeout=120,
        )
        if ok:
            self.assertEqual(result.returncode, 0, result.stderr)
        else:
            self.assertNotEqual(result.returncode, 0)
            self.assertNotIn("Traceback", result.stderr)
        return result.stdout if ok else result.stderr

    def test_public_files(self):
        self.assertIn("mdpro3-summon/SKILL.md", self.names)
        for name in self.names:
            self.assertTrue(name.startswith("mdpro3-summon/"))
            self.assertNotRegex(
                name, r"(__pycache__|\.bundle|\.cdb|assets/(backgrounds|title|foregrounds|audio)/)"
            )
        self.assertEqual(len(self.names), len(set(self.names)))

    def test_catalog(self):
        def query(*args):
            return json.loads(self.cli("lookup.py", *args))

        self.assertEqual(query("attribute")["total"], 7)
        self.assertEqual(
            query("attribute", "暗")["items"][0]["local_files"], {"audio": False, "background": False}
        )
        self.assertEqual(query("card", "84013237")["items"][0]["id"], 84013237)
        self.assertGreater(query("effect", "融合", "--type", "playable")["total"], 0)
        self.assertGreater(query("cue", "summonfusion00_01")["total"], 0)
        self.assertGreater(query("sound", "dark")["total"], 0)

    def test_local_library(self):
        library = self.out / "本机库"
        folder = library / "assets/backgrounds"
        folder.mkdir(parents=True)
        (folder / "dark.mp4").touch()
        data = json.loads(self.cli("lookup.py", "attribute", "dark", "--library", library))
        self.assertTrue(data["items"][0]["local_files"]["background"])
        error = self.cli(
            "mix_cues.py",
            "--timeline",
            "summonfusion00_01tl.playable",
            "--seconds",
            "3",
            "--out",
            "test.wav",
            ok=False,
        )
        self.assertIn("--library", error)
        self.assertFalse((self.out / "test.wav").exists())

    @unittest.skipUnless(HAS_VIDEO, "需要 Pillow、FFmpeg 和 ffprobe")
    def test_demo(self):
        path = self.out / "成片 demo.mp4"
        self.cli("compose.py", "--demo", "--out", path)
        probe = subprocess.check_output(
            ["ffprobe", "-v", "error", "-count_frames", "-show_streams", "-of", "json", path]
        )
        video, audio = json.loads(probe)["streams"]
        self.assertEqual((video["codec_name"], video["width"], video["height"]), ("h264", 1600, 900))
        self.assertEqual((video["r_frame_rate"], video["nb_read_frames"]), ("60/1", "100"))
        self.assertEqual((audio["codec_name"], audio["sample_rate"]), ("aac", "48000"))
        self.assertLess(abs(float(video["duration"]) - float(audio["duration"])), 1 / 60)


if __name__ == "__main__":
    unittest.main()
