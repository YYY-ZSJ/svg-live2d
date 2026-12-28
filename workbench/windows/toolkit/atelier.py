"""SVG Live2D Studio统一入口。相对输入和输出以调用者的当前目录为准。"""
import argparse
import json
import os
from pathlib import Path
import subprocess
import sys

import app

STUDIO = app.SOURCE / 'studio'
PYTHON = app.RUNTIME / 'python/python.exe'
HELP = r"""SVG Live2D Studio     Windows x64

  skills [关键词] [--json]              按工作环节选 Skill，可加 --notes 或 --refs
  skills export [技能名] --out 新目录     另存单项或全部项目技能
  tools [关键词] [--json]               查工具、示例、文档和可复制的命令
  make 输入 --out 新目录 [--release]    SVG、PSD、角色或分场 → 工程、编辑页、校样
  make 工程 --out 新目录 --with-images  允许含已内嵌图片的角色工程，逐层核验
  ai help --find 关键词                  找到小范围的试算、修改和复验指令
  ai 工程.json [操作]                    查询、试算或批量编辑。加 --out 另存
  studio 命令 ...                       直接调用 Studio CLI
  flow auto "需求" --project 目录        版本管理、局部预览、完整出片与复核
  model search 关键词                    查询脸发、手、四肢、躯干、衣装和肤色
  model rebuild --out 新目录             复建建模练习
  summon lookup card 卡号                本地索引、属性和时间轴
  summon compose --demo --out 星枭.mp4   用内置演示合成召唤动画
  interop / asset ...                   动作参数与工程资产的格式迁移
  surfaces demo --out 风铃              用原生 SVG 复建表面动画、遮挡和逐帧校样
  frames 成片 [--out 新包.zip]           转换 Spine 4.2 逐帧附件和图集
  doctor / check                        运行环境诊断 / 核对整套文件摘要
  menu / open                           命令行制作菜单 / 打开 Studio 桌面

示例  .\svg-live2d.cmd make Studio\source\studio\examples\ai-leaf.svg --out 我的叶片
示例  .\svg-live2d.cmd ai help --find 眨眼
所有路径可用中文，带空格时加双引号。成片转换只输出图集和时间线，不推断骨骼。
"""

def doctor():
    app.doctor()
    import importlib.metadata
    ffprobe = app.FFMPEG.with_name('ffprobe.exe')
    probe = subprocess.check_output([ffprobe,'-version'],env=app.environment(),encoding='utf8')
    print(probe.splitlines()[0])
    print('Python Playwright',importlib.metadata.version('playwright'),flush=True)
    app.run(app.NODE,STUDIO/'cli.mjs','info',STUDIO/'examples/ai-ribbon.svgrig.json')

def tools(args):
    p = argparse.ArgumentParser(prog='svg-live2d tools',description='用词查找命令、工具和离线文档')
    p.add_argument('query',nargs='*')
    p.add_argument('--json',action='store_true')
    p.add_argument('--limit',type=int,default=10)
    p.add_argument('--start',type=int,default=1)
    opts = p.parse_args(args)
    if opts.start<1 or not 1<=opts.limit<=100:
        p.error('start 从 1 起，limit 为 1~100')
    from skills import matches
    words = ' '.join(opts.query).casefold().split()
    data = json.loads(Path(__file__).with_name('catalog.json').read_bytes())
    rows = [row for row in data if matches(words,' '.join(row.values()))]
    start = opts.start-1
    page = [{k:v for k,v in row.items() if k!='keywords'} for row in rows[start:start+opts.limit]]
    more = start + len(page)<len(rows)
    if opts.json:
        print(json.dumps(dict(total=len(rows),items=page,next=start+len(page)+1 if more else None),
                         ensure_ascii=False,separators=(',',':')))
        return
    for row in page:
        print(row['title'],'·',row['summary'],'\n ',row.get('command') or row.get('href'))
    print('共',len(rows),'项', f' · 下一页加 --start {start+len(page)+1}' if more else '')

def frames(args):
    p = argparse.ArgumentParser(prog='svg-live2d frames')
    p.add_argument('films',type=Path,nargs='*')
    p.add_argument('--out',type=Path,help='单部成片的输出路径，必须为新文件')
    opts = p.parse_args(args)
    if opts.out and len(opts.films)>1:
        p.error('指定 --out 时只接受一部成片')
    if not opts.films:
        from winfiles import choose_file
        path = choose_file('film')
        if not path:
            return
        opts.films = [path]
    from spine_media import export_finished
    for src in opts.films:
        out = opts.out or src.with_name(src.name+'.spine-frames.zip')
        print(json.dumps(export_finished(src,out),ensure_ascii=False))

def verify():
    from workflow.cache import sha
    bad = []
    rows = (app.ROOT/'SHA256SUMS').read_text(encoding='utf8').splitlines()
    for row in rows:
        expected,name = row.split('  ',1)
        path = (app.ROOT/name).resolve()
        if not path.is_relative_to(app.ROOT) or not path.is_file() or sha(path)!=expected:
            bad.append(name)
    if bad or not rows:
        raise ValueError(f'{len(bad)} 项缺失或有变动 {bad[:8]}')
    print(f'校验通过 · {len(rows)} 个随包文件')

def choose_tool(group,args):
    if group=='model':
        target = app.SOURCE / 'modeling'
        names = ('search','rebuild')
    else:
        target = app.SOURCE / 'mdpro3-summon/scripts'
        names = ('lookup','compose','mix_cues','export_sources','index_game')
    if not args or args[0] in ('-h','--help','help'):
        print(group,' / '.join(names))
        return
    name,*rest = args
    if name not in names:
        raise ValueError('可用入口 '+' / '.join(names))
    if group=='model':
        app.run(app.NODE,target/(name+'.mjs'),*rest)
    else:
        app.run(PYTHON,'-B','-X','utf8',target/(name+'.py'),*rest)

def use_runtime():
    # Playwright 的 Python 驱动在 Chromium 启动前读取当前进程的环境。
    env = app.environment()
    os.environ.clear()
    os.environ.update(env)


def main(command,args):
    if command in ('help','-h','--help'):
        print(HELP)
        print(app.HELP)
    elif command=='studio' and (not args or args[0] in ('help','--help','-h')):
        print('studio new / info / inspect / diagnostics / pack / stream / sdk / scene / scene-render / asset / ai')
        print('查看具体做法请运行 tools 关键词，或打开 Guide/index.html。')
    elif command=='studio' and args[0]=='scene' and args[1:] in (['--help'],['-h'],[]):
        print('studio scene 分场.scene.json 新剪辑台.html')
        print('studio scene-render 分场.scene.json 新成片.mp4')
    elif command in ('ai','asset','studio'):
        if command=='studio' and args[0]=='psd' and '--assets' in args:
            paths=args[args.index('--assets')+1:]
            if not paths or not (Path(paths[0])/'node_modules/ag-psd/dist/bundle.js').is_file():
                raise ValueError('PSD 解码组件 ag-psd 不完整。请重新解压 runtime/psd 或用 --assets 指定完整依赖目录')
        app.run(app.NODE,STUDIO/'cli.mjs',*([command] if command!='studio' else []),*args)
    elif command=='interop':
        app.run(app.NODE,STUDIO/'interop-cli.mjs',*args)
    elif command=='flow':
        app.run(PYTHON,'-B','-X','utf8',app.SOURCE/'build.py',*args)
    elif command=='skills':
        import skills
        skills.main(args)
    elif command=='make':
        import create_project
        create_project.main(args)
    elif command in ('model','summon'):
        choose_tool(command,args)
    elif command=='surfaces':
        import surface_entry
        surface_entry.main(args)
    elif command=='frames':
        frames(args)
    elif command=='tools':
        tools(args)
    elif command=='doctor' and not args:
        doctor()
    elif command=='check' and not args:
        verify()
    elif command=='menu' and not args:
        app.menu()
    elif command=='open' and not args:
        subprocess.Popen([PYTHON.with_name('pythonw.exe'),'-B','-X','utf8',
                          Path(__file__).with_name('desktop.py')],env=app.environment())
    else:
        app.dispatch(command,args)

if __name__=='__main__':
    try:
        use_runtime()
        main(sys.argv[1] if len(sys.argv)>1 else ('open' if sys.stdin.isatty() else 'help'),sys.argv[2:])
    except subprocess.CalledProcessError as exc:
        sys.exit(exc.returncode)
    except (OSError,KeyError,ValueError,TypeError,ImportError,RuntimeError) as exc:
        sys.exit('未完成 · '+str(exc)[:1200])
    except (EOFError,KeyboardInterrupt):
        sys.exit(130)
