"""把公开离线网页版复制到新目录，拆出在线加载的编辑器。"""
import argparse
import base64
import gzip
import hashlib
import json
from pathlib import Path
import re
import shutil

from build import build

DECODER = re.compile(r'<script id="psd-decoder" src="data:text/javascript;base64,([^"]+)"></script>')
MODULES = re.compile(r'<script type="importmap">(.+?)</script>', re.S)
ENTRY = """<script type="module">import 'studio/ui.mjs';</script>"""
DESK = '<script src="Desk/studio.js"></script>'
JS = 'data:text/javascript;base64,'


def decode(value):
    # btoa 每个字符读取一个字节，保留 JS 源文件原来的 UTF-8 字节。
    return base64.b64decode(value, validate=True).decode('latin1')


def split_editor(html):
    decoder, modules = DECODER.findall(html), MODULES.findall(html)
    if [len(decoder), len(modules), html.count(ENTRY), html.count(DESK)] != [1] * 4:
        raise ValueError('需要未拆分且带 PSD 解码器的完整网页入口')
    files = json.loads(modules[0])['imports']
    if 'studio/ui.mjs' not in files or not all(src.startswith(JS) for src in files.values()):
        raise ValueError('编辑器模块内容不完整')
    data = {'psd': decode(decoder[0]), 'modules': {name: decode(src[len(JS):]) for name, src in files.items()}}
    raw = json.dumps(data, ensure_ascii=False, separators=(',', ':')).encode()
    payload = gzip.compress(raw, compresslevel=9, mtime=0)
    name = 'Desk/editor-' + hashlib.sha256(payload).hexdigest()[:16] + '.bin'
    page = MODULES.sub('', DECODER.sub('', html)).replace(ENTRY, '')
    page = page.replace(DESK, f'<script data-engine="{name}" src="Desk/studio.js"></script>')
    return page, name, payload


def prepare(source, dest):
    source, dest = source.resolve(), dest.resolve()
    if dest.exists() or dest.is_relative_to(source):
        raise ValueError('请指定应用目录外尚不存在的输出目录')
    if json.loads((source / 'version.json').read_bytes()).get('platform') != 'web':
        raise ValueError('只支持公开网页发行版')
    build(source, check=True)
    page, name, payload = split_editor((source / 'index.html').read_text('utf8'))
    shutil.copytree(source, dest, ignore=shutil.ignore_patterns('.git', '__pycache__'))
    (dest / 'SHA256SUMS').unlink(missing_ok=True)
    (dest / 'index.html').write_bytes(page.encode())
    (dest / name).write_bytes(payload)
    (dest / '.nojekyll').touch()
    print(f'入口 {len(page.encode()):,} 字节，编辑器 {len(payload):,} 字节')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path, help='解压的网页发行目录')
    parser.add_argument('dest', type=Path, help='待新建的静态站点目录')
    args = parser.parse_args()
    prepare(args.source, args.dest)
