"""按分场播放器和取帧选项隔离 PNG 序列，允许复用已完整落盘的绝对帧。"""
import hashlib
import json
from pathlib import Path
import struct
import tempfile


def _write(path, data):
    tmp = tempfile.NamedTemporaryFile(dir=path.parent, delete=False)
    pending = Path(tmp.name)
    try:
        with tmp:
            tmp.write(data)
        pending.replace(path)
    finally:
        pending.unlink(missing_ok=True)


def _complete(png, size):
    return (png.startswith(b'\x89PNG\r\n\x1a\n\0\0\0\rIHDR' + struct.pack('>II', *size))
            and png.endswith(b'\0\0\0\0IEND\xaeB\x60\x82'))


def frame_signature(html, browser, flags, size, transparent, opaque, supersample):
    with html.open('rb') as source:
        page = hashlib.file_digest(source, 'sha256').hexdigest()
    settings = {'version': 1, 'sceneHTML': page, 'browser': browser, 'flags': flags,
                'size': size, 'transparent': transparent, 'opaque': opaque, 'supersample': supersample}
    return json.dumps(settings, sort_keys=True, indent=2).encode()


class FrameSequence:
    def __init__(self, root, html, browser, flags, size, transparent, opaque, supersample):
        signature = frame_signature(html, browser, flags, size, transparent, opaque, supersample)
        self.folder = Path(root).resolve() / hashlib.sha256(signature).hexdigest()
        self.digests = self.folder / 'sha256'
        self.digests.mkdir(parents=True, exist_ok=True)
        _write(self.folder / 'source.json', signature)
        self.size = size
        self.reused = 0
        self.rendered = 0

    def _stamp(self, name, data):
        return f'{hashlib.sha256(data).hexdigest()}  {self.folder.name}/{name}\n'.encode()

    def fetch(self, frame, render):
        name = f'frame-{frame:08d}.png'
        image, stamp = self.folder / name, self.digests / (name + '.sha256')
        if image.is_file() and stamp.is_file():
            data = image.read_bytes()
            if _complete(data, self.size) and self._stamp(name, data) == stamp.read_bytes():
                self.reused += 1
                return data
        data = render(frame)
        if not _complete(data, self.size):
            raise ValueError(f'第 {frame} 帧 PNG 不完整或画幅不符')
        _write(image, data)
        _write(stamp, self._stamp(name, data))
        self.rendered += 1
        return data

    def report(self):
        return {'directory': str(self.folder), 'rendered': self.rendered, 'reused': self.reused}
