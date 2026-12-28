"""验证续渲的输入隔离、损坏恢复与最终 MP4 逐帧一致性。"""
import base64
from pathlib import Path
import subprocess
import tempfile
import unittest

from observe import HERE
from scene_frames import FrameSequence
from scene_render import render


PIXEL = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=')


class SceneFrames(unittest.TestCase):
    def test_scope(self):
        with tempfile.TemporaryDirectory() as tmp:
            html = Path(tmp) / 'film.html'
            html.write_text('v1', encoding='utf8')
            config = dict(root=tmp, html=html, browser='A', flags=[], size=(1, 1),
                          transparent=False, opaque=True, supersample=1)
            initial = FrameSequence(**config)
            initial.fetch(8, lambda _: PIXEL)
            self.assertEqual(FrameSequence(**config).fetch(8, lambda _: self.fail()), PIXEL)
            # A matching file/checksum pair from another frame is still stale.
            for directory, suffix in [(initial.folder, ''), (initial.digests, '.sha256')]:
                (directory / ('frame-00000009.png' + suffix)).write_bytes(
                    (directory / ('frame-00000008.png' + suffix)).read_bytes())
            initial.fetch(9, lambda _: PIXEL)
            self.assertEqual(initial.rendered, 2)
            for key, value in [('browser', 'B'), ('flags', ['--test']), ('size', (2, 1)),
                               ('supersample', 2), ('opaque', False)]:
                self.assertNotEqual(initial.folder, FrameSequence(**{**config, key: value}).folder)
            alpha = FrameSequence(**{**config, 'opaque': False, 'transparent': True})
            self.assertNotEqual(initial.folder, alpha.folder)
            html.write_text('v2', encoding='utf8')
            changed = FrameSequence(**config)
            with self.assertRaisesRegex(ValueError, 'PNG'):
                changed.fetch(8, lambda _: PIXEL[:-3])
            self.assertEqual(list(changed.folder.glob('*.png')), [])
            with self.assertRaises(InterruptedError):
                changed.fetch(8, self.interrupt)
            self.assertEqual(changed.fetch(8, lambda _: PIXEL), PIXEL)
            self.assertEqual(changed.rendered, 1)

    @staticmethod
    def interrupt(frame):
        raise InterruptedError()

    def test_resume(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            data = subprocess.check_output(['node', '--input-type=module', '-e', """
                import {newFilm} from './scene-model.mjs';
                import {fox} from './example-fox.mjs';
                const f=newFilm(fox(),{width:256,height:144,fps:24}),shot=f.shots[0];
                shot.actors[0].keys.push([9,{x:120,y:80,angle:12,opacity:.85,scale:.4},'linear']);
                console.log(JSON.stringify(f));
            """], cwd=HERE)
            source = folder / 'scene.json'
            source.write_bytes(data)
            cache = folder / 'cache'
            first = render(source, folder / 'partial.mp4', 2, 9, frames_dir=cache)['frameSequence']
            self.assertEqual((first['rendered'], first['reused']), (7, 0))
            frames = sorted(Path(first['directory']).glob('*.png'))
            frames[1].write_bytes(frames[1].read_bytes()[:-1])
            frames[2].write_bytes(frames[0].read_bytes())
            resumed = render(source, folder / 'resumed.mp4', 1, 10, frames_dir=cache)['frameSequence']
            self.assertEqual((resumed['rendered'], resumed['reused']), (4, 5))
            fresh = render(source, folder / 'fresh.mp4', 1, 10)
            self.assertNotIn('frameSequence', fresh)
            self.assertEqual(source.read_bytes(), data)

            def decode(name):
                return subprocess.check_output(['ffmpeg', '-v', 'error', '-i', str(folder / name),
                                                '-map', '0:v', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'])
            expected = decode('fresh.mp4')
            self.assertEqual(len(expected), 256 * 144 * 3 * 9)
            self.assertTrue(decode('resumed.mp4') == expected)


if __name__ == '__main__':
    unittest.main()
