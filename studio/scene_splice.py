"""把同版渲染的分段 ZIP 按绝对帧和采样位置接回旧整片。"""
from bisect import bisect_right
from contextlib import ExitStack, contextmanager
import json
from pathlib import Path
import subprocess
import tempfile
import wave
from zipfile import ZipFile

from observe import CHROME_FLAGS, HERE
from scene_archive import INDEX_PAGE, archive_digest, archive_origin, output_path, publish, write_archive


class Package:
    def __init__(self, archive):
        self.archive = archive
        try:
            stamp = json.loads(archive.getinfo('frames.json').comment)
            self.digest = stamp.pop('sha256')
            self.manifest = stamp['manifest']
            self.start, self.end = self.manifest['start'], self.manifest['end']
            self.browser = stamp['browser']
            self.origin = stamp
        except (KeyError, TypeError, ValueError, AttributeError) as error:
            raise ValueError('缺少分场包来源，请用新版 scene-render 重新导出') from error
        if stamp.get('version') != 1 or not all(type(n) is int for n in (self.start, self.end)):
            raise ValueError('不支持的分场包版本或帧号')

    def verify(self, origin):
        if self.origin != {**origin, 'manifest': self.manifest}:
            raise ValueError(f'工程、播放器或浏览器版本不匹配 {self.archive.filename}')
        if self.digest != archive_digest(self.archive, self.origin):
            raise ValueError(f'分场包内容或索引已变更 {self.archive.filename}')

    @contextmanager
    def sound(self):
        audio = self.manifest['audio']
        with self.archive.open('mix.wav') as data, wave.open(data) as stream:
            if stream.getparams()[:4] != (2, 2, audio['rate'], audio['end'] - audio['start']):
                raise ValueError('分场混音格式或长度不符')
            yield stream

    def png(self, frame):
        return self.archive.read(f'frame-{frame-self.start+1:06d}.png')


def _copy_samples(source, target, count):
    while count > 0:
        n = min(count, source.getframerate())
        data = source.readframes(n)
        if len(data) != 4 * n:
            raise ValueError('混音采样不完整')
        target.writeframesraw(data)
        count -= n


def _mix(path, base, parts):
    with base.sound() as original, wave.open(str(path), 'wb') as output:
        output.setparams(original.getparams())
        for part in parts:
            audio = part.manifest['audio']
            _copy_samples(original, output, audio['start'] - output.tell())
            with part.sound() as patch:
                _copy_samples(patch, output, patch.getnframes())
            original.setpos(audio['end'])
        _copy_samples(original, output, original.getnframes() - output.tell())
        if output.tell() != original.getnframes():
            raise ValueError('接回后的混音长度不符')


def _assemble(folder, before, after, base, parts):
    manifests = [p.manifest for p in (base, *parts)]
    result = subprocess.run(['node', HERE/'scene-splice.mjs', before, after, folder, str(INDEX_PAGE)],
                            input=json.dumps(manifests).encode(), capture_output=True)
    if result.returncode:
        raise ValueError(result.stderr.decode().strip())
    package = json.loads(result.stdout)
    base.verify(archive_origin(folder/'before.html', base.browser, CHROME_FLAGS, base.manifest))
    origin = archive_origin(folder/'after.html', base.browser, CHROME_FLAGS, package['manifest'])
    for part in parts:
        part.verify(origin)
    audio = folder/'mix.wav'
    _mix(audio, base, parts)
    starts = [part.start for part in parts]

    def png(frame):
        i = bisect_right(starts, frame) - 1
        source = parts[i] if i >= 0 and frame < parts[i].end else base
        return source.png(frame)

    with (folder/'pages.jsonl').open(encoding='utf8') as pages:
        write_archive(map(json.loads, pages), folder/'movie.zip', audio, package, png, origin)


def splice(after, dest, before, original, *patches):
    dest = output_path(dest)
    if not patches or any(Path(p).suffix.lower() != '.zip' for p in (dest, original, *patches)):
        raise ValueError('接回需要完整 .zip、至少一个补片 .zip 和新 .zip 文件名')
    dest.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=dest.parent) as tmp, ExitStack() as files:
        base, *parts = [Package(files.enter_context(ZipFile(f))) for f in (original, *patches)]
        parts.sort(key=lambda p: p.start)
        _assemble(Path(tmp), before, after, base, parts)
        return {'frames': base.end, 'spliced': sum(p.end-p.start for p in parts), 'parts': len(parts),
                **publish(Path(tmp)/'movie.zip', dest)}
