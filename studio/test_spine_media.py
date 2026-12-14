"""真实解码 MP4、WebM、GIF，另核对 Studio 序列的原始 PNG 字节和非零起点。"""
import json
import subprocess
import tempfile
import unittest
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

from PIL import Image

from spine_media import export_finished


class SpineMediaTest(unittest.TestCase):
    def setUp(self):
        work = tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.root = Path(work.name)
        self.output = self.root / '成片.spine.zip'
        self.images = []
        for i, color in enumerate(('red', 'lime', 'blue')):
            image = Image.new('RGBA', (16, 12), color)
            image.putpixel((2, 1), (0, 0, 0, 0))
            image.save(self.root / f'in-{i}.png')
            self.images.append(image)

    def convert(self, source):
        info = export_finished(source, self.output)
        self.assertEqual(info['frames'], 3)
        with ZipFile(self.output) as package:
            manifest = json.loads(package.read('manifest.json'))
            data = json.loads(package.read('skeleton.json'))
            keys = data['animations']['animation']['slots']['frames']['attachment']
            self.assertEqual(len(keys), 4)
            self.assertEqual(keys[-1]['time'], manifest['duration'])
            pages = [package.read('images/' + frame['name'] + '.png') for frame in manifest['frames']]
        return manifest, pages

    def check_video(self, suffix, encoder, decoder):
        source = self.root / ('video' + suffix)
        subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-framerate', '4', '-i', 'in-%d.png',
                        *encoder, source], cwd=self.root, check=True)
        rgba = subprocess.check_output(['ffmpeg', '-nostdin', '-v', 'error', *decoder, '-i', source,
                                        '-pix_fmt', 'rgba', '-f', 'rawvideo', '-'])
        manifest, pages = self.convert(source)
        self.assertEqual(manifest['duration'], 0.75)
        self.assertEqual([f['time'] for f in manifest['frames']], [0, 0.25, 0.5])
        self.assertEqual(b''.join(Image.open(BytesIO(p)).convert('RGBA').tobytes() for p in pages), rgba)
        return pages

    def test_mp4(self):
        self.check_video('.mp4', ['-c:v', 'libx264', '-pix_fmt', 'yuv420p'], [])

    def test_webm_alpha(self):
        pages = self.check_video('.webm', ['-c:v', 'libvpx-vp9', '-lossless', '1', '-pix_fmt', 'yuva420p'],
                                 ['-c:v', 'libvpx-vp9'])
        self.assertEqual(Image.open(BytesIO(pages[0])).getpixel((2, 1))[3], 0)

    def test_variable_gif(self):
        source = self.root / '输入.gif'
        self.images[0].save(source, save_all=True, append_images=self.images[1:],
                            duration=[10, 70, 250], loop=0, disposal=2)
        manifest, pages = self.convert(source)
        self.assertEqual([f['duration'] for f in manifest['frames']], [0.01, 0.07, 0.25])
        for original, page in zip(self.images, pages):
            frame = Image.open(BytesIO(page))
            self.assertEqual(frame.getpixel((2, 1))[3], 0)
            self.assertEqual(frame.getpixel((0, 0)), original.getpixel((0, 0)))

    def sequence(self, first='frame-000001.png'):
        source = self.root / 'frames.zip'
        frames = []
        with ZipFile(source, 'w') as archive:
            for i, duration in enumerate([0.25, 0.25, 0.1]):
                name = f'frame-{i+1:06d}.png'
                archive.write(self.root / f'in-{i}.png', name)
                frames.append(dict(name=name if i else first, time=1 + i / 4, duration=duration))
            archive.writestr('frames.json', json.dumps(dict(width=16, height=12, fps=4, frames=frames)))
        return source

    def test_png_verbatim(self):
        source = self.sequence()
        manifest, pages = self.convert(source)
        self.assertEqual(manifest['duration'], 0.6)
        self.assertEqual([f['time'] for f in manifest['frames']], [0, 0.25, 0.5])
        self.assertEqual(pages, [(self.root / f'in-{i}.png').read_bytes() for i in range(3)])
        with self.assertRaises(FileExistsError):
            export_finished(source, self.output)

    def test_reject_unsafe_frame(self):
        with self.assertRaises(ValueError):
            export_finished(self.sequence('../frame-000001.png'), self.output)
        self.assertFalse(self.output.exists())


if __name__ == '__main__':
    unittest.main()
