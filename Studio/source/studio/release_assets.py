"""Collect passive SVG dependencies without rewriting the editable source tree."""
import base64
import hashlib
import mimetypes
import re
from pathlib import Path
from urllib.parse import unquote, urlsplit

URL = re.compile(r'''url\(\s*(?:"([^"\n]*)"|'([^'\n]*)'|([^\s)'"(]+))\s*\)''',re.I)
MIMES = {'.svg':'image/svg+xml','.woff':'font/woff','.woff2':'font/woff2','.ttf':'font/ttf','.otf':'font/otf','.avif':'image/avif'}


def css_uris(text):
    text=re.sub(r'/\*.*?\*/','',text,flags=re.S)
    if re.search(r'@import\b',text,re.I):
        raise ValueError('离线样式需直接包含原 CSS，请先将 @import 引用的内容纳入 SVG')
    for match in URL.finditer(text):
        yield next(s for s in match.groups() if s is not None)


def dependencies(node):
    if not isinstance(node,list) or len(node)<2 or not isinstance(node[0],str) or not isinstance(node[1],dict):return
    tag,attrs,*children=node;tag=tag.split(':')[-1]
    for key,value in attrs.items():
        if key.split(':')[-1]=='href' and tag!='a' and value and not value.startswith(('#','data:')):
            if tag not in ('image','feImage'):
                raise ValueError(f'外置 {tag} 的 SVG 引用需要先并入编辑源：{value}')
            yield value
        elif isinstance(value,str) and 'url(' in value.lower():yield from css_uris(value)
    if tag=='style':yield from css_uris(''.join(c for c in children if isinstance(c,str)))
    for child in children:yield from dependencies(child)


def historical_uris(value):
    if isinstance(value,dict):
        if value.get('scope')=='attr':
            for side in ['before','after']:
                v=value.get(side)
                if isinstance(v,str):
                    if value.get('key','').split(':')[-1]=='href': yield v
                    elif 'url(' in v.lower():yield from css_uris(v)
        for entry in value.values():yield from historical_uris(entry)
    elif isinstance(value,list):
        if len(value)>=2 and isinstance(value[0],str) and isinstance(value[1],dict):yield from dependencies(value)
        else:
            for entry in value:yield from historical_uris(entry)


def record(raw,mime):
    if not mime or not re.fullmatch(r'[\w.+-]+/[\w.+-]+',mime):raise ValueError('资源 MIME 类型无效')
    return {'mime':mime,'data':base64.b64encode(raw).decode('ascii'),'sha256':hashlib.sha256(raw).hexdigest()}


def collect(model, project, declared):
    table=dict(model.get('resources',{}));paths={p.resolve() for p in declared}
    for name,r in table.items():
        try:computed=record(base64.b64decode(r['data'],validate=True),r['mime'])
        except (KeyError,ValueError,TypeError) as e:raise ValueError(f'工程资源无效 {name}') from e
        if r.get('sha256')!=computed['sha256']:raise ValueError(f'工程资源摘要不一致 {name}')
    refs=set(dependencies(model['source']['svg']));refs.update(historical_uris(model.get('history',{})))
    for ref in sorted(refs):
        if not ref or ref.startswith(('#','data:')) or ref in table: continue
        uri=urlsplit(ref)
        if uri.scheme or uri.netloc or uri.fragment or not uri.path or Path(unquote(uri.path)).is_absolute():
            raise ValueError(f'缺少可打包的本地资源 {ref}，请在工程资源表提供原始字节，或使用本地相对路径')
        source=(project.parent/unquote(uri.path)).resolve()
        if source not in paths and not source.is_relative_to(project.parent):raise ValueError(f'位于工程目录外的资源须列入 profile.assets：{ref}')
        if not source.is_file():raise ValueError(f'找不到资源 {ref}')
        mime=MIMES.get(source.suffix.lower()) or mimetypes.guess_type(source.name)[0]
        table[ref]=record(source.read_bytes(),mime)
    if table:model['resources']=table
    return {uri:{'mime':r['mime'],'sha256':r['sha256']} for uri,r in table.items()}
