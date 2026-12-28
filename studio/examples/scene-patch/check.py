"""独立核对本例的分段与全片。只读取 ZIP，按原片的帧率及采样率计算边界。"""
from hashlib import sha256
from html import unescape
from io import BytesIO
import json
import math
from pathlib import Path
import sys
import wave
from zipfile import ZipFile


FPS = 30000 / 1001
CUTS = [('head', 0, 7), ('lead', 7, 11), ('patch-a', 11, 13), ('one', 13, 14),
        ('patch-b', 14, 19), ('tail', 19, 25)]


def sample(frame, fps=FPS):
    return math.floor(frame * 48000 / fps + .5)


def captions(data, count, fps=FPS):
    def frame(stamp):
        hour, minute, second = map(float, stamp.replace(',', '.').split(':'))
        return round((hour * 3600 + minute * 60 + second) * fps)

    text = [''] * count
    for cue in data.decode().removeprefix('WEBVTT\n\n').strip().split('\n\n'):
        lines = cue.splitlines()
        if lines[0].isdigit():
            lines.pop(0)
        a, b = map(frame, lines.pop(0).split(' --> '))
        assert 0 <= a < b <= count and not any(text[a:b])
        text[a:b] = [unescape('\n'.join(lines))] * (b - a)
    return text


def read_package(path, start, end, fps, size):
    first, last = sample(start, fps), sample(end, fps)
    with ZipFile(path) as archive:
        info = json.loads(archive.read('frames.json'))
        assert info['fps'] == fps and (info['width'], info['height']) == size
        assert info['supersample'] == 2 and not info['transparent']
        assert (info['start'], info['end']) == (start, end)
        assert info['audio'] == dict(rate=48000, start=first, end=last)
        with wave.open(BytesIO(archive.read('mix.wav'))) as sound:
            assert sound.getparams()[:4] == (2, 2, 48000, last - first)
            pcm = sound.readframes(sound.getnframes())
            assert len(pcm) == 4 * sound.getnframes()
        count = end - start
        files = info.get('captionFiles', [])
        assert files in ([], ['captions.srt', 'captions.vtt'])
        assert len(archive.namelist()) == count + 2 + len(files)
        words = [''] * count
        if files:
            srt, vtt = [captions(archive.read(name), count, fps) for name in files]
            assert srt == vtt and any(srt)
            words = srt
        assert len(info['frames']) == count
        result = []
        for i, row in enumerate(info['frames']):
            n = start + i
            assert row == dict(frame=n, time=n / fps, name=f'frame-{i+1:06d}.png')
            a, b = sample(n, fps) - first, sample(n + 1, fps) - first
            result.append((archive.read(row['name']), pcm[4*a:4*b], words[i]))
        return result


def read_range(path, start, end):
    rows = read_package(path, start, end, FPS, (240, 136))
    assert any(row[2] for row in rows) == (start < 20 and end > 7)
    return rows


def check(folder, patch=None):
    old = read_range(folder / 'old.zip', 0, 25)
    full = read_range(folder / 'full.zip', 0, 25)
    for channel in range(3):
        changed = [i for i in range(25) if old[i][channel] != full[i][channel]]
        assert changed == list(range(11, 19)), (channel, changed)
    for i, (_, _, text) in enumerate(full):
        layers = [(7 <= i < 20, '林间 <回声> & 风'), (8 <= i < 16, '喂？'), (11 <= i < 19, '我在这里。')]
        assert text == '\n'.join(line for visible, line in layers if visible)
    assembled = []
    for name, a, b in CUTS:
        chunk = read_range(folder / f'{name}.zip', a, b)
        assert chunk == full[a:b], name
        assembled.extend(chunk)
    assert assembled == full
    if patch is not None:
        assert old[:11] + read_range(patch, 11, 19) + old[19:] == full
    png, pcm, subtitles = zip(*full)
    return dict(frames=len(full), stereoSamples=sum(map(len, pcm)) // 4,
                cuts=[a for _, a, _ in CUTS] + [25], changed=[11, 19],
                oneFrame=[sample(13), sample(14)], subtitleFrames=sum(map(bool, subtitles)),
                pngSHA256=sha256(b''.join(png)).hexdigest(), pcmSHA256=sha256(b''.join(pcm)).hexdigest())


if __name__ == '__main__':
    print(json.dumps(check(*map(Path, sys.argv[1:]))))
