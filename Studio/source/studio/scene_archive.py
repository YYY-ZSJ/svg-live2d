"""分场无损包。画面逐帧写，索引分批读取，字幕和取景沿用分场工作台。"""
import hashlib
import json
import os
from pathlib import Path
from shutil import COPY_BUFSIZE
from zipfile import ZIP_STORED, ZipFile, ZipInfo

from scene_frames import frame_signature


INDEX_PAGE = 1024


def output_path(dest):
    dest = Path(dest)
    if dest.exists() or dest.is_symlink():
        raise FileExistsError(f'请另存到新文件，目标已存在 {dest}')
    return dest.resolve()


def publish(result, dest):
    if os.name == 'nt':
        os.rename(result, dest)
    else:
        os.link(result, dest)
    with dest.open('rb') as file:
        digest = hashlib.file_digest(file, 'sha256').hexdigest()
    return {'file': str(dest), 'sha256': digest, 'bytes': dest.stat().st_size}


def archive_origin(html, browser, flags, manifest):
    size = manifest['width'], manifest['height']
    signature = frame_signature(html, browser, flags, size, manifest['transparent'], False,
                                manifest.get('supersample', 1))
    return {'version': 1, 'source': hashlib.sha256(signature).hexdigest(),
            'browser': browser, 'manifest': manifest}


def _origin_hash(origin):
    return hashlib.sha256(json.dumps(origin, sort_keys=True, separators=(',', ':')).encode())


def _record(digest, name, checksum):
    digest.update(name.encode() + b'\0' + checksum.digest())


def archive_digest(archive, origin):
    digest = _origin_hash(origin)
    for item in archive.infolist():
        if item.compress_type != ZIP_STORED:
            raise ValueError('需要未重新压缩的命令行分场包')
        with archive.open(item) as data:
            _record(digest, item.filename, hashlib.file_digest(data, 'sha256'))
    return digest.hexdigest()


def _add_file(archive, path, digest):
    info = ZipInfo(path.name)
    info.file_size = path.stat().st_size
    checksum = hashlib.sha256()
    with path.open('rb') as source, archive.open(info, 'w') as target:
        while data := source.read(COPY_BUFSIZE):
            target.write(data)
            checksum.update(data)
    _record(digest, path.name, checksum)


def _add_bytes(archive, name, data, digest):
    archive.writestr(ZipInfo(name), data)
    _record(digest, name, hashlib.sha256(data))


def frame_pages(page, start, end):
    for first in range(start, end, INDEX_PAGE):
        args = [start, first, min(first + INDEX_PAGE, end)]
        yield page.evaluate('args=>sceneDesk.frameRows(...args)', args)


def write_archive(pages, target, audio, description, png, origin):
    manifest = description['manifest']
    start, end = manifest['start'], manifest['end']
    index = target.with_name('frames.json')
    digest = _origin_hash(origin)
    with ZipFile(target, 'x') as archive:
        with index.open('x', encoding='utf8') as data:
            data.write(json.dumps(manifest, separators=(',', ':'))[:-1] + ',"frames":[')
            cursor = start
            for rows in pages:
                if cursor != start:
                    data.write(',')
                data.write(json.dumps(rows, separators=(',', ':'))[1:-1])
                for row in rows:
                    if row['frame'] != cursor:
                        raise ValueError(f'帧索引不连续，缺第 {cursor} 帧')
                    _add_bytes(archive, row['name'], png(cursor), digest)
                    cursor += 1
            if cursor != end:
                raise ValueError('帧索引长度不符')
            data.write(']}')
        _add_file(archive, index, digest)
        _add_file(archive, audio, digest)
        for name, text in description['subtitles'].items():
            _add_bytes(archive, name, text.encode('utf8'), digest)
        # 来源放在目录注释，旧版读到的媒体文件和索引格式保持原样。
        seal = {**origin, 'sha256': digest.hexdigest()}
        archive.getinfo('frames.json').comment = json.dumps(seal, separators=(',', ':')).encode()
