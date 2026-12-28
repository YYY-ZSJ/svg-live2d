"""分场补片。整包、相邻帧、声画边界、再修订及错包拦截。"""
from hashlib import sha256
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from zipfile import ZipFile

from observe import HERE
from scene_render import render
from scene_splice import splice


def digest(file):
    return sha256(file.read_bytes()).hexdigest()


class SceneSplice(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        tmp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(tmp.cleanup)
        folder = cls.folder = Path(tmp.name)
        cls.before, cls.after = folder/'before.json', folder/'after.json'
        subprocess.run(['node', HERE/'examples/scene-patch/fixture.mjs', cls.before], check=True)
        film = json.loads(cls.before.read_bytes())
        shot = film['shots'][1]
        shot['captions'][0]['text'] = '我在这里。'
        shot['audio'][0]['volume'] = .21
        cls.after.write_text(json.dumps(film), encoding='utf8')
        cls.original, cls.reference = folder/'old.zip', folder/'reference.zip'
        render(cls.before, cls.original)
        render(cls.after, cls.reference)
        cls.left, cls.one, cls.right = folder/'left.zip', folder/'one.zip', folder/'right.zip'
        for file, a, b in [(cls.left, 11, 13), (cls.one, 13, 14), (cls.right, 14, 19)]:
            render(cls.after, file, a, b)

    def test_adjacent(self):
        joined = self.folder/'joined.zip'
        inputs = (self.before, self.original, self.right, self.one, self.left)
        initial = list(map(digest, inputs))
        output = subprocess.check_output(['node', HERE/'cli.mjs', 'scene-render', self.after, joined,
                                          '--splice', *inputs])
        info = json.loads(output)
        self.assertEqual((info['frames'], info['spliced'], info['parts']), (25, 8, 3))
        self.assertEqual(info['sha256'], digest(joined))
        self.assertEqual(digest(joined), digest(self.reference))
        self.assertEqual(initial, list(map(digest, inputs)))
        with ZipFile(joined) as full, ZipFile(self.one) as part:
            self.assertEqual(part.read('mix.wav')[44:], full.read('mix.wav')[44+4*20821:44+4*22422])
            self.assertNotIn(str(self.folder).encode(), full.getinfo('frames.json').comment)
            for ext in ['srt', 'vtt']:
                text = full.read('captions.'+ext).decode()
                self.assertIn('林间 &lt;回声&gt; &amp; 风\n喂？\n我在这里。', text)

    def reject(self, message, *sources, after=None):
        dest = self.folder/'bad.zip'
        with self.assertRaisesRegex(ValueError, message):
            splice(after or self.after, dest, self.before, *sources)
        self.assertFalse(dest.exists())

    def test_mismatch(self):
        self.reject('完整', self.left, self.reference)
        self.reject('未覆盖', self.original, self.left, self.right)
        self.reject('重叠', self.original, self.reference, self.one)
        self.reject('工程', self.original, self.original)
        self.reject('工程', self.reference, self.reference)
        self.reject('没有', self.original, self.reference, after=self.before)
        options = self.folder/'background.zip'
        render(self.after, options, 11, 19, keep_background=True)
        self.reject('透明度', self.original, options)
        film = json.loads(self.after.read_bytes())
        film['shots'][0]['frames'] += 1
        longer = self.folder/'longer.json'
        longer.write_text(json.dumps(film), encoding='utf8')
        self.reject('重出整片', self.original, self.reference, after=longer)
        with self.assertRaisesRegex(FileExistsError, '另存'):
            splice(self.after, self.original, self.before, self.original, self.reference)
        with self.assertRaisesRegex(ValueError, 'zip'):
            splice(self.after, self.folder/'bad.mp4', self.before, self.original, self.reference)

    def test_legacy_and_modified(self):
        # The same entries can still be read without the new provenance metadata.
        legacy, edited = self.folder/'legacy.zip', self.folder/'edited.zip'
        with ZipFile(self.one) as source, ZipFile(legacy, 'x') as old, ZipFile(edited, 'x') as bad:
            for info in source.infolist():
                data = source.read(info)
                old.writestr(info.filename, data)
                bad.writestr(info, data if info.filename != 'mix.wav' else data[:-1]+bytes([data[-1]^1]))
        with ZipFile(legacy) as old, ZipFile(self.one) as fresh:
            self.assertEqual(old.namelist(), fresh.namelist())
            for name in old.namelist():
                self.assertEqual(old.read(name), fresh.read(name))
        self.reject('缺少', self.original, self.left, legacy, self.right)
        self.reject('已变更', self.original, self.left, edited, self.right)

    def test_silent_edges_and_second_revision(self):
        film = json.loads(self.before.read_bytes())
        for key in ['music', 'sounds', 'models', 'captions']:
            film[key] = []
        for shot in film['shots']:
            for key in ['actors', 'audio', 'captions']:
                shot[key] = []
        old, new = self.folder/'silent.json', self.folder/'titles.json'
        old.write_text(json.dumps(film), encoding='utf8')
        film['captions'] = [dict(start=0, end=1, text='始'), dict(start=24, end=25, text='终')]
        new.write_text(json.dumps(film), encoding='utf8')
        base, reference = self.folder/'silent.zip', self.folder/'titles.zip'
        first, last = self.folder/'first.zip', self.folder/'last.zip'
        render(old, base)
        render(new, reference)
        render(new, first, 0, 1)
        render(new, last, 24, 25)
        joined = self.folder/'edges.zip'
        result = splice(new, joined, old, base, first, last)
        self.assertEqual((result['sha256'], result['spliced']), (digest(reference), 2))
        with ZipFile(joined) as archive:
            self.assertEqual(archive.read('mix.wav')[44:], bytes(40040*4))
        # Use the joined archive as the base of another edit. Remove both subtitle files.
        restored = splice(old, self.folder/'restored.zip', new, joined, base)
        self.assertEqual(restored['sha256'], digest(base))
