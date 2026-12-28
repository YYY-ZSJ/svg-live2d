"""安装 SVG Live2D Studio 的可选浏览器、视频编码器和 OpenCV 视频插件。"""
import argparse
import hashlib
import json
import os
import shutil
import sys
import tempfile
from http.client import HTTPException
from pathlib import Path
from urllib.error import URLError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen
from zipfile import BadZipFile, ZipFile


ROOT = Path(__file__).resolve().parents[1]
RUNTIME = ROOT / 'runtime'
LOCK = ROOT / 'licenses/optional-windows.lock.json'
TARGETS = {
    'chromium': RUNTIME / 'chromium',
    'ffmpeg': RUNTIME / 'ffmpeg',
    'opencv': RUNTIME / 'python/Lib/site-packages/cv2/opencv_videoio_ffmpeg500_64.dll',
}
BLOCK = 1024 * 1024


def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def check_path(path):
    if path.is_symlink() or path.is_junction():
        raise ValueError(f'不能写入或验证重定向路径 {path}')


def validate(target, files):
    for name, expected in files.items():
        path = target / name
        check_path(path)
        if not path.is_file() or digest(path) != expected:
            raise ValueError(f'文件缺失或校验失败 {path}')


def missing_components(items):
    pending = []
    for key, target in TARGETS.items():
        for node in [target, *target.parents]:
            if node == ROOT:
                break
            check_path(node)
        if not target.parent.is_dir():
            raise ValueError(f'基础包不完整，找不到 {target.parent}')
        if not target.exists():
            pending.append(key)
            continue
        try:
            validate(target.parent if key == 'opencv' else target, items[key]['files'])
        except ValueError as exc:
            raise ValueError(f'{exc}。已保留原文件。请将 {target} 移到备份目录后再运行安装。') from exc
        print(f'{key} 已通过本地校验', flush=True)
    return pending


def receive(url, out, size):
    request = Request(url, headers={'User-Agent':'SVG-Live2D-Studio-Setup/1'})
    total = out.stat().st_size if out.exists() else 0
    if total:
        request.add_header('Range', f'bytes={total}-')
    with urlopen(request, timeout=90) as reply:
        if urlsplit(reply.url).scheme != 'https':
            raise ValueError('下载被重定向到非 HTTPS 地址')
        if reply.status == 200:
            total = 0
        elif reply.status != 206 or reply.getheader('Content-Range') != f'bytes {total}-{size-1}/{size}':
            raise ValueError('上游分段范围与请求不符')
        with out.open('ab' if total else 'wb') as stream:
            while block := reply.read(BLOCK):
                total += len(block)
                if total > size:
                    raise ValueError('下载文件大于登记大小')
                stream.write(block)
                if total % (5 * BLOCK) == 0 or total == size:
                    print(f'  {total / BLOCK:.1f} / {size / BLOCK:.1f} MiB', flush=True)
    if total != size:
        raise ConnectionError('上游连接提前结束')


def transfer(url, out, size):
    for attempt in range(3):
        try:
            return receive(url, out, size)
        except (URLError, HTTPException, ConnectionError, TimeoutError):
            if attempt == 2:
                raise
            print('连接中断，正在重试…', flush=True)


def archive_for(row, cache, offline):
    url = urlsplit(row['url'])
    if url.scheme != 'https' or url.hostname not in {'github.com', 'files.pythonhosted.org'}:
        raise ValueError('下载地址不属于登记的上游')
    filename = Path(url.path).name
    archive = cache / filename
    check_path(archive)

    def verify(path):
        if path.stat().st_size != row['bytes'] or digest(path) != row['sha256']:
            raise ValueError(f'下载包校验失败 {filename}。请检查来源或指定其他缓存目录。')

    if archive.is_file():
        verify(archive)
    else:
        if offline:
            raise FileNotFoundError(f'离线缓存缺少 {archive}')
        print('下载', row['url'], flush=True)
        cache.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=cache) as tmp:
            part = Path(tmp) / 'download'
            transfer(row['url'], part, row['bytes'])
            verify(part)
            part.rename(archive)
    return archive


def unpack(archive, row, dest):
    with ZipFile(archive) as source:
        for name in row['files']:
            rel = Path(name)
            if rel.anchor or '..' in rel.parts or os.path.isreserved(name) or not rel.name:
                raise ValueError(f'安装清单中有异常路径 {name}')
            path = dest / rel
            path.parent.mkdir(parents=True, exist_ok=True)
            member = row['prefix'] + name
            with source.open(member) as inp, path.open('xb') as out:
                shutil.copyfileobj(inp, out, BLOCK)
    validate(dest, row['files'])


def install(items, pending, cache, offline):
    # 所有组件都在同一卷校验通过后，再逐个原子移入。已有组件不会被覆盖。
    with tempfile.TemporaryDirectory(dir=RUNTIME) as tmp:
        ready = {}
        for key in pending:
            row = items[key]
            archive = archive_for(row, cache, offline)
            folder = Path(tmp) / key
            unpack(archive, row, folder)
            ready[key] = folder / TARGETS[key].name if key == 'opencv' else folder
        for key, source in ready.items():
            source.rename(TARGETS[key])
            print(f'{key} 安装成功', flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache', type=Path, help='指定存放上游原始 ZIP 和 wheel 的目录')
    parser.add_argument('--offline', action='store_true', help='只使用缓存，禁止联网')
    parser.add_argument('--check', action='store_true', help='核对已安装文件，不下载或写入')
    args = parser.parse_args()
    if sys.platform != 'win32' or sys.maxsize <= 2**32:
        raise ValueError('此安装入口需要 Windows x64 版 Studio')
    items = json.loads(LOCK.read_bytes())['components']
    pending = missing_components(items)
    if pending:
        if args.check:
            raise ValueError('未安装组件 ' + ', '.join(pending))
        cache = args.cache or Path(os.getenv('LOCALAPPDATA') or Path.home()) / 'SvgLive2DStudio/downloads'
        print('离线缓存', cache, flush=True)
        install(items, pending, cache, args.offline)
    print('Studio 桌面与视频组件已就绪。')


if __name__ == '__main__':
    try:
        main()
    except (ValueError, OSError, HTTPException, BadZipFile, KeyError) as exc:
        print(f'安装检查未完成。{exc}', file=sys.stderr)
        sys.exit(1)
    except KeyboardInterrupt:
        sys.exit(130)
