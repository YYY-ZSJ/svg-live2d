"""将工作台源码和公开目录合并为可通过 file:// 加载的 Desk/studio.js。"""
import argparse
import json
from pathlib import Path

UI = Path(__file__).resolve().parent / 'ui'
STYLES = ('base', 'cards', 'mobile', 'showcase')
SCRIPTS = ('icons', 'common', 'engine', 'showcase', 'cards', 'studio', 'files',
           'skills', 'assistant', 'panels', 'actions', 'mount')


def literal(value):
    return json.dumps(value, ensure_ascii=False, separators=(',', ':'), allow_nan=False).replace('<', '\\u003c')


def compile_workbench(catalog):
    for key in ('version', 'skills', 'tools', 'projects', 'films', 'show', 'guide', 'labs', 'methods'):
        if not catalog.get(key):
            raise ValueError(f'Desk/catalog.json 缺少 {key} 或内容为空')
    if any('localKey' in film for film in catalog['films']):
        raise ValueError('公开工作台不接受本机工程入口')
    styles = '\n'.join((UI / f'{name}.css').read_text('utf8') for name in STYLES)
    code = ['(()=>{', '"use strict";', f'const DB={literal(catalog)};', f'const CSS={literal(styles)};']
    code.extend((UI / f'{name}.js').read_text('utf8') for name in SCRIPTS)
    code.append('})();\n')
    return '\n'.join(code).encode('utf8')


def build(root, check=False):
    entry = (root / 'index.html').read_text('utf8')
    if entry.count('src="Desk/studio.js"') != 1:
        raise ValueError('index.html 应恰好引入一次 Desk/studio.js')
    desk = root / 'Desk'
    data = json.loads((desk / 'catalog.json').read_bytes())
    output = compile_workbench(data)
    script = desk / 'studio.js'
    if check:
        if not script.exists() or script.read_bytes() != output:
            raise ValueError('Desk/studio.js 与源码或目录不一致，请先重新构建')
    else:
        script.write_bytes(output)
    return script


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('root', type=Path, help='已解压的 Studio 应用根目录')
    parser.add_argument('--check', action='store_true', help='只比对结果，不写文件')
    args = parser.parse_args()
    try:
        print('校验通过' if args.check else '已生成', build(args.root, args.check))
    except (OSError, ValueError) as exc:
        parser.exit(1, f'{exc}\n')
