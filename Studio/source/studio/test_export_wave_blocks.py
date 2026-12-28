"""Exercise short writes and audio clock failures without any browser or device."""
import io
import tempfile
import unittest
import wave
from pathlib import Path
from unittest.mock import Mock,patch

from export_movie import movie
from export_render import write_wave


def header(frames,silent):
    buf=io.BytesIO()
    with wave.open(buf,'wb') as f:
        f.setnchannels(2)
        f.setsampwidth(2)
        f.setframerate(48000)
        f.writeframes(bytes(4*frames))
    data=buf.getvalue()
    return {'rate':48000,'frames':frames,'silent':silent,'bytes':len(data),'header':list(data[:44])}


class WaveTest(unittest.TestCase):
    def setUp(self):
        directory=tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.folder=Path(directory.name)

    def save(self,name,info,*packets,skip=False):
        self.closed=False
        def fake():
            try:
                yield info
                yield from packets
            finally:self.closed=True
        target=self.folder/name
        with patch('export_render.render_parts',return_value=fake()):
            self.assertEqual(write_wave(None,target,{},Mock(),skip_silence=skip),info)
        self.assertTrue(self.closed)
        return target

    def test_single_sample_and_silence(self):
        audible=header(1,False)
        pcm=b'\xee\xfe\x10\x02'
        self.assertEqual(self.save('one.wav',audible,pcm).read_bytes(),bytes(audible['header'])+pcm)
        silent=header(1003,True)
        self.assertFalse(self.save('mix.wav',silent,skip=True).exists())
        path=self.save('quiet.wav',silent)
        with wave.open(str(path)) as f:
            self.assertEqual((f.getnframes(),f.getframerate(),f.getnchannels()),(1003,48000,2))
            self.assertEqual(f.readframes(1003),bytes(4012))

    def test_incomplete_or_overlong_data_is_not_accepted(self):
        for i,chunks in enumerate([[],[b'x'],[b'x'*8]]):
            with self.assertRaisesRegex(ValueError,'长度'):
                self.save(f'bad-{i}',header(1,False),*chunks)
            self.assertTrue(self.closed)
        with self.assertRaisesRegex(ValueError,'意外'):
            self.save('unexpected',header(1,True),b'x',skip=True)

    def test_failure_releases_pending_stream(self):
        with self.assertRaisesRegex(OSError,'disk full'),patch.object(Path,'open',side_effect=OSError('disk full')):
            self.save('full',header(1,False),b'data')
        self.assertTrue(self.closed)

    def test_clock_mismatch_stops_before_encoding(self):
        def frames(opts):
            yield {'count':1,'ticks':1,'rate':48000,'fps':24,'width':6,'height':6}
            raise AssertionError('不应读取画面')
        with patch('export_movie.shutil.which',return_value='ffmpeg'),self.assertRaisesRegex(ValueError,'时钟不一致'):
            movie(self.folder,lambda *_:header(2,True),{'format':'mp4'},stream=frames)
