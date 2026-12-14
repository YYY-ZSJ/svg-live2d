"""按工程相对路径和键查看有限摘要，避免整行 SVG 或逐帧报告进入对话。"""
from itertools import islice
from .cache import brief_text, read_json
from .projects import local

MAX_CHARS = 900
LINE = 150
ITEMS = 12


def compact(value):
    if isinstance(value, dict):
        return f"{len(value)} 键 " + ' '.join(str(k)[:36] for k in islice(value,ITEMS))
    if isinstance(value, list):
        return f"{len(value)} 项 " + (compact(value[0]) if value else '')
    text = brief_text(str(value)[:LINE+1])
    return text[:LINE] + ('…' if len(text)>LINE else '')


def inspect(root, name, key, start, count):
    file = local(root, name)
    if file.suffix.lower()=='.json':
        data = read_json(file)
        for part in key.split('.') if key else ():
            data = data[int(part)] if isinstance(data,list) else data[part]
        return compact(data)[:MAX_CHARS]
    if file.suffix.lower() not in ('.py','.mjs','.js','.md','.txt','.csv','.svg','.html','.xml','.css'):
        raise ValueError('仅支持文本或 JSON')
    start = max(1,start)
    with file.open(encoding='utf-8-sig') as stream:
        lines = islice(stream, start-1, start-1+max(1,min(count,ITEMS)))
        return '\n'.join(f'{i} {compact(line.rstrip())}' for i,line in enumerate(lines,start))[:MAX_CHARS]
