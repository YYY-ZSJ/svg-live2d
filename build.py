"""在本地管理 SVG Live2D 作品。默认只读，release 仅生成本机交付件。"""
import argparse
from pathlib import Path
from os.path import relpath
import sys

sys.dont_write_bytecode = True
from workflow.brief import inspect
from workflow.cache import Build, digest, read_json, save_json, sha
from workflow.intent import suggest
from workflow.projects import DEFAULT, OUTPUT, create, fork, local, locate, studio_source

ROOT = Path(__file__).resolve().parent
WORKER = ROOT / 'workflow/studio.py'
TARGETS = ('edit','motion','preview','release')


def options():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', nargs='?', default='status',
                        choices=('auto','status','create','fork','inspect','plan','verify',*TARGETS))
    parser.add_argument('request', nargs='?', default='', help='用户原话或 inspect 的版本内相对路径')
    parser.add_argument('--project', type=Path, default=DEFAULT, help='作品目录，默认为 ./作品')
    parser.add_argument('--source', type=Path, help='新建时提供原画、SVG 或 Studio 工程')
    parser.add_argument('--target', choices=TARGETS, default='release', help='预估构建范围')
    parser.add_argument('--crop', nargs=4, type=float, default=[0,0,100,100],
                        metavar=('X','Y','W','H'), help='预览区域的左、上、宽、高百分比')
    parser.add_argument('--key', default='', help='JSON 键路径，点号分隔')
    parser.add_argument('--start', type=int, default=1)
    parser.add_argument('--lines', type=int, default=6)
    args = parser.parse_args()
    x,y,w,h = args.crop
    if not (0<=x<x+w<=100 and 0<=y<y+h<=100):
        parser.error('裁剪区域必须在 0 到 100% 之间')
    return args


def advise(request, data, source, previous):
    rig = source and source.name.lower().endswith('.svgrig.json')
    changes = set()
    if source and sha(source)!=previous:
        changes.add('motion' if rig else 'art')
    result = suggest(request,has_art=bool(source),has_rig=bool(rig),changed=changes)
    print(data['name'], 'V'+str(data['version']),
          '已发布' if data['published']==data['version'] else '草稿')
    print('／'.join(result['scope']), result['reason'], ' '.join(result['focus']))
    if source:
        print('源文件',source)
    if data.get('verified'):
        v = data['verified']
        print(f"V{data['published']} 已核验 · {v['layers']} 顶层组 · {v['bones']} 骨 · {v['tracks']} 轨道")


def stages(b, source, target, crop, art):
    out = local(b.root, OUTPUT)
    cmd = [sys.executable,'-B','-X','utf8',WORKER]
    studio = ROOT/'studio'
    modules = ('*.mjs','*.html','*.css','import_svg.py','release_assets.py','observe.py','export_movie.py')
    tools = digest({p.name:sha(p) for mask in modules for p in studio.glob(mask) if p.is_file()})
    recipe = [sha(source),source.name,tools,sha(WORKER),art]
    if 'pack' not in b.hits:
        b.step('pack', recipe, [OUTPUT+'/Studio.html',OUTPUT+'/播放.html'], [*cmd,'pack',source,out,art])
    if target=='preview':
        # 小图放入缓存，已发布版本保持只读。
        b.step('preview', [recipe,crop], [relpath(b.cache/'关键帧.png',b.root)],
               [*cmd,'preview',source,b.cache,out/'播放.html',*map(str,crop)])
    if target=='release':
        b.step('video', recipe, [OUTPUT+'/作品.mp4',OUTPUT+'/作品.gif'], [*cmd,'video',source,out])
        b.step('verify', recipe, [OUTPUT+'/核验.json'], [*cmd,'verify',source,out])
    return out


def execute(args, data, path, b, source):
    if not source:
        raise ValueError('只有原画，需先制作分层 SVG 或 Studio 动画工程')
    target = {'plan': args.target, 'verify':'release'}.get(args.action,args.action)
    published = data['version']==data['published']
    art = data.get('artPolicy','vector')
    if published and args.action=='preview':
        stages(b,source,'motion',args.crop,art)
        if b.changed:
            raise ValueError('已发布版本或工具发生变化，请用 fork 在草稿中预览')
        b.plan = False
    out = stages(b,source,target,args.crop,art)
    print('待执行' if b.plan else '已执行',' '.join(b.changed) or '无','｜复用', ' '.join(b.hits) or '无')
    if args.action=='plan':
        return
    if b.plan and b.changed:
        raise ValueError('输入或成品未通过摘要复核。请在草稿中构建，已发布版本先 fork')
    if target=='release':
        report = read_json(out/'核验.json')
        if not report['passed']:
            raise ValueError('核验失败')
        kind = f"内嵌图片 {report['images']} 层" if report.get('images') else '纯矢量'
        print(kind, 'PASS ｜离线页面 PASS ｜MP4 / GIF 解码帧数 PASS',report['expected'])
    if not published and not b.plan:
        b.state['source'] = sha(source)
        save_json(b.path,b.state)
        if target=='release':
            record = {k:v for k,v in b.tasks.items() if k!='preview'}
            save_json(path.parent/'记录'/(b.root.name+'.json'),dict(tasks=record,source=b.state['source']))
            save_json(path,dict(data,published=data['version'],verified=report))
    print('位置',b.cache/'关键帧.png' if target=='preview' else out)


def main(args):
    if args.action=='create':
        create(args.project,args.source)
    path,data,root = locate(args.project)
    if args.action=='inspect':
        print(inspect(root,args.request,args.key,args.start,args.lines))
        return
    if args.action=='fork':
        print('新草稿',fork(path,data,root))
        return
    published = data['version']==data['published']
    b = Build(root,path.parent/'.build'/root.name, plan=published or args.action in ('plan','verify'))
    if published:
        record = read_json(path.parent/'记录'/(root.name+'.json'))
        b.tasks.update(record['tasks'])
        b.state['source'] = record['source']
    source = studio_source(root,data)
    if args.action in ('status','auto','create'):
        return advise('新建' if args.action=='create' else args.request,data,source,b.state.get('source'))
    execute(args,data,path,b,source)


if __name__=='__main__':
    try:
        main(options())
    except (ValueError, OSError, RuntimeError, KeyError, IndexError) as error:
        print('未完成',str(error)[:550],file=sys.stderr)
        sys.exit(1)
