"""CLI 无损分场，独立验证绝对采样边界、索引分页和缓存复用。"""
from hashlib import sha256
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch
from zipfile import ZipFile
from playwright.sync_api import Error as BrowserError

from observe import HERE
from scene_render import render


class SceneArchive(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name)
        self.source = self.folder / 'film.scene.json'
        subprocess.run(['node', HERE / 'examples/scene-patch/fixture.mjs', self.source], check=True)

    def test_guards(self):
        existing = self.folder / 'old.zip'
        existing.write_bytes(b'keep')
        with self.assertRaises(FileExistsError):
            render(self.source, existing)
        self.assertEqual(existing.read_bytes(), b'keep')
        with self.assertRaisesRegex(ValueError, 'zip'):
            render(self.source, self.folder / 'bad.wav')
        dest = self.folder / 'new.zip'
        for cache in [dest, dest / 'nested', self.source]:
            with self.assertRaisesRegex(ValueError, 'PNG'):
                render(self.source, dest, frames_dir=cache)
        with self.assertRaisesRegex(ValueError, '半开'):
            render(self.source, dest, 3, 3)
        self.assertFalse(dest.exists())

    def test_pages_chunks_and_cache(self):
        cache = self.folder / 'cache'
        full, part = self.folder / 'full.zip', self.folder / 'part.ZIP'
        first = render(self.source, full, frames_dir=cache)
        self.assertTrue(first['transparent'])
        self.assertEqual(first['frameSequence']['rendered'], 25)
        # Force 3-frame index pages and 2-frame audio blocks on this short selection.
        with patch('scene_archive.INDEX_PAGE', 3), patch('scene_render.MIX_SECONDS', .07), \
                patch('zipfile.ZIP_FILECOUNT_LIMIT', 5):
            result = render(self.source, part, 10, 19, frames_dir=cache)
        self.assertIn(b'PK\x06\x06', part.read_bytes()[-120:])  # ZIP64 central directory
        self.assertEqual(result['frameSequence']['reused'], 9)
        self.assertEqual(result['sha256'], sha256(part.read_bytes()).hexdigest())
        with ZipFile(full) as old, ZipFile(part) as new:
            manifest = json.loads(new.read('frames.json'))
            self.assertEqual(manifest['captionFiles'], ['captions.srt', 'captions.vtt'])
            self.assertEqual(manifest['audio'], dict(rate=48000, start=16016, end=30430))
            self.assertEqual(new.read('mix.wav')[44:], old.read('mix.wav')[44+4*16016:44+4*30430])
            self.assertEqual([row['frame'] for row in manifest['frames']], list(range(10, 19)))
            for i, row in enumerate(manifest['frames'], 1):
                self.assertEqual(row['name'], f'frame-{i:06d}.png')
                self.assertEqual(new.read(row['name']), old.read(f'frame-{i+10:06d}.png'))

    def test_single_late_frame(self):
        # The whole WAV would exceed RIFF. Neither opening the page nor extracting a frame may pre-mix it.
        film = json.loads(self.source.read_bytes())
        film['shots'][0]['frames'] = 690000
        self.source.write_text(json.dumps(film), encoding='utf8')
        dest = self.folder / 'late.zip'
        info = render(self.source, dest, 690000, 690001)
        with ZipFile(dest) as archive:
            self.assertEqual(info['audio'], dict(rate=48000, start=1105104000, end=1105105602))
            self.assertEqual(len(archive.read('mix.wav')), 44 + 4 * 1602)
            self.assertTrue(any(archive.read('mix.wav')[44:]))
            self.assertEqual(json.loads(archive.read('frames.json'))['frames'][0]['frame'], 690000)
        huge = self.folder / 'huge.zip'
        with self.assertRaisesRegex(BrowserError, 'WAV'):
            render(self.source, huge)
        self.assertFalse(huge.exists())
