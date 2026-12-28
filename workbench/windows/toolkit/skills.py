"""按项目技能、制作摘记或参考资料检索。可把选定技能复制到全新文件夹。"""
import argparse
import json
import re
from pathlib import Path
from shutil import copytree, ignore_patterns
from tempfile import TemporaryDirectory

import app

ROOT = app.ROOT
SKILLS = ROOT/'Skills'

def read(path):
    return json.loads(path.read_bytes())

def export(items,names,target):
    by_id = {item['id']:item for item in items}
    unknown = set(names)-by_id.keys()
    if unknown:
        raise ValueError('未知技能 '+' '.join(sorted(unknown)))
    dest = target.resolve()
    if dest.exists():
        raise ValueError('技能导出只接受新目录。已存在的安装目录不会被覆盖。')
    dest.parent.mkdir(parents=True,exist_ok=True)
    selected = names or list(by_id)
    with TemporaryDirectory(dir=dest.parent) as temp:
        work = Path(temp)/'skills'
        work.mkdir()
        for key in dict.fromkeys(selected):
            src = (ROOT/by_id[key]['entry']).parent.resolve(strict=True)
            if not src.is_relative_to(ROOT) or src.name!=key or not (src/'SKILL.md').is_file():
                raise ValueError('无效技能目录 '+key)
            copytree(src,work/key,ignore=ignore_patterns('__pycache__','*.pyc'))
        work.rename(dest)
    print(f'已另存 {len(set(selected))} 个技能至 {dest}。调用动画内核时仍使用本套件的 svg-live2d.cmd。')

def keyword(word,text):
    if word in text:
        return True
    if len(word)<4 or len(word)>48 or not re.fullmatch(r'[\u3400-\u9fff]+',word):
        return False
    # 短语可由多个动作组成。保留至少两个字的部位或动作，避免“手”之类单字泛命中。
    phrase = re.sub('如何|怎么|之后|的时候|[时后的与和被]','',word)
    if not phrase:
        return False
    reachable = {0}
    for end in range(2,len(phrase)+1):
        if any(phrase[start:end] in text for start in reachable if end-start>=2):
            reachable.add(end)
    return len(phrase) in reachable

def matches(query,text):
    text = text.casefold()
    return all(keyword(word,text) for word in query)

def sources(items,mode,specialty):
    # 多个专业技能引用同一本课本时，用资料编号合并。
    paths = [ROOT/row['entry'] for row in items if row.get('model')]
    stem = '制作摘记' if mode=='notes' else '资料索引'
    files = [path.parent/'references'/(stem+'.jsonl') for path in paths]
    files.append(SKILLS/('摘记补编.jsonl' if mode=='notes' else '资料补编.jsonl'))
    seen = set()
    for file in files:
        if not file.exists():
            continue
        with file.open(encoding='utf-8-sig') as stream:
            for line in stream:
                if not line.strip():
                    continue
                row = json.loads(line)
                if row['id'] in seen or row.get('specialty') and not specialty:
                    continue
                seen.add(row['id'])
                yield row

def main(args):
    items = read(SKILLS/'catalog.json')['items']
    if args and args[0]=='export':
        parser = argparse.ArgumentParser(prog='svg-live2d skills export',description='复制七个制作技能和 Studio 总入口，或单列若干 ID')
        parser.add_argument('ids',nargs='*')
        parser.add_argument('--out',type=Path,required=True)
        opts = parser.parse_args(args[1:])
        return export(items,opts.ids,opts.out)
    p = argparse.ArgumentParser(prog='svg-live2d skills',description=__doc__)
    p.add_argument('terms',nargs='*',help='关键词，可用空格分开')
    p.add_argument('--json',action='store_true')
    p.add_argument('--limit',type=int,default=8)
    p.add_argument('--start',type=int,default=1)
    p.add_argument('--specialty',action='store_true',help='包含独立标记的成人结构教学索引')
    mode = p.add_mutually_exclusive_group()
    mode.add_argument('--notes',action='store_true',help='查项目制作摘记')
    mode.add_argument('--refs',action='store_true',help='查资料索引')
    opts = p.parse_args(args)
    if opts.start<1 or not 1<=opts.limit<=100:
        p.error('start 从 1 起，limit 为 1~100')
    query = ' '.join(opts.terms).casefold().split()
    if opts.notes or opts.refs:
        rows = sources(items,'notes' if opts.notes else 'refs',opts.specialty or '成人结构' in query or '专业解剖' in query)
        keys = ('id','title','skills','text','url','specialty','reason','source','historicalLicense')
    else:
        rows = items
        keys = ('id','title','summary','entry','href')
    found = []
    total = 0
    for row in rows:
        if not matches(query,' '.join(map(str,row.values()))):
            continue
        total += 1
        if opts.start <= total < opts.start+opts.limit:
            found.append({k:row[k] for k in keys if k in row})
    following = opts.start+len(found) if opts.start+len(found)<=total else None
    if opts.json:
        print(json.dumps(dict(total=total,items=found,next=following),ensure_ascii=False,separators=(',',':')))
        return
    for row in found:
        print(row['id'],row.get('title',''),'\n ',row.get('summary') or row.get('text') or row.get('url',''))
        if 'historicalLicense' in row:
            item=row['historicalLicense']
            print(' ',item['license'],item['terms'],item['note'])
        if 'reason' in row:
            print(' ',row['reason'],'·',row['source'])
        if 'entry' in row:
            print(' ',row['entry'])
    print('共',total,'项',f' · 下一页加 --start {following}' if following else '')

if __name__=='__main__':
    import sys
    main(sys.argv[1:])
