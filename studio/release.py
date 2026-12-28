"""Build a portable multi-project Studio ZIP from a publication profile (stdlib + Node)."""
import argparse
import hashlib
import html
import json
import os
import re
import shutil
import subprocess
import tempfile
import zipfile
from pathlib import Path
from urllib.parse import quote

from release_assets import collect
from release_modeling import build_labs, copy_showcase, read_tools
from release_source import copy_source

HERE=Path(__file__).resolve().parent
FORMAT='svg-live2d.offline-release'
AI_GUIDE='svg-live2d/references/07_AI拆分与补画提示词.md'
BINDING_GUIDE='svg-live2d/references/08_智能体绑定与复查.md'


def write_json(path,value):
    path.write_text(json.dumps(value,ensure_ascii=False,sort_keys=True,indent=2),encoding='utf-8',newline='\n')


def digest(path):
    with path.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()


def text_field(data,key):
    v=data.get(key)
    if not isinstance(v,str) or not v.strip():raise ValueError(f'发行清单缺少 {key}')
    return v.strip()


def project_id(entry,used):
    slug=text_field(entry,'id');key=slug.lower()
    if not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_-]*',slug) or key in used or key in {'con','nul','prn','aux',*(f'com{i}' for i in range(1,10)),*(f'lpt{i}' for i in range(1,10))}:
        raise ValueError(f'工程目录 ID 重复或不能跨平台使用：{slug}')
    used.add(key);return slug


def pack_project(root,base,entry,slug):
    source_note,license_note=text_field(entry,'source'),text_field(entry,'license')
    source=(base/text_field(entry,'project')).resolve(strict=True)
    model=json.loads(source.read_text(encoding='utf-8-sig'))
    paths=[(base/name).resolve(strict=True) for name in entry.get('assets',[])]
    folder=root/'projects'/slug;folder.mkdir(parents=True)
    cli=root/'source/studio/cli.mjs'
    resources=collect(model,source,paths)
    project=folder/'project.svgrig.json'
    # For projects already self-contained this is a byte-for-byte copy, including undo history.
    if not resources:shutil.copyfile(source,project)
    else:project.write_text(json.dumps(model,ensure_ascii=False,separators=(',',':')),encoding='utf-8',newline='\n')
    recipe=entry.get('commands')
    if recipe:
        operation=(base/recipe).resolve(strict=True)
        subprocess.run(['node',str(cli),'apply',str(project),str(operation)],check=True,stdout=subprocess.DEVNULL)
        # The publication contains the approved project; editor-local recovery stays in the staging directory.
        project.with_name(project.name+'.bak').unlink(missing_ok=True)
        model=json.loads(project.read_text(encoding='utf-8'))
        previous=set(model.get('resources',{}));resources=collect(model,source,paths)
        if previous!=set(model.get('resources',{})):
            project.write_text(json.dumps(model,ensure_ascii=False,separators=(',',':')),encoding='utf-8',newline='\n')
        paths.append(operation)
    modes=('editor','player','release') if 'movie' in entry else ('editor','player')
    for mode in modes:
        subprocess.run(['node',str(cli),'pack',str(project),str(folder/f'{mode}.html'),mode],check=True,stdout=subprocess.DEVNULL)
    assets=[];names=set()
    for asset in paths:
        if not asset.is_file():raise ValueError(f'随附素材不是文件 {asset.name}')
        name=asset.name;sha=digest(asset)
        if name.casefold() in names:name=sha[:12]+'-'+name
        if name.casefold() in names:continue
        names.add(name.casefold());relative='assets/'+name;dest=folder/relative
        dest.parent.mkdir(exist_ok=True);shutil.copyfile(asset,dest);assets.append({'file':relative,'sha256':sha})
    check=entry.get('paintCheck')
    if check is not None and (not isinstance(check,dict) or check.get('name') not in ('fill','stroke')
                              or any(not isinstance(check.get(k),str) or not check[k].strip() for k in ('id','value'))):
        raise ValueError(f'原稿验收需要有效的路径 id、fill 或 stroke 和试验颜色：{slug}')
    return {'id':slug,'title':entry.get('title') or model['title'],'source':source_note,'license':license_note,'assets':assets,
            **({'paintCheck':{k:check[k] for k in ('id','name','value')}} if check is not None else {}),
            'sourceSvgSha256':model['source'].get('sha256'),'sourceProjectSha256':digest(source),'packagedProjectSha256':digest(project),
            'resources':resources,'version':model['version'],'revision':model['revision'],'provenance':model.get('provenance',{})}


def package_films(root,base,title,entries,projects):
    films=[]
    for source,p in zip(entries,projects,strict=True):
        if 'movie' not in source:continue
        spec=source['movie']
        if not isinstance(spec,dict):raise ValueError(f"{p['id']} 的 movie 应包含 file")
        options={'cover','markers','note','category','fps'}
        extra=set(spec)-options-{'file'}
        if extra:raise ValueError('未知影片字段 '+', '.join(sorted(extra)))
        folder='projects/'+p['id']+'/'
        video=folder+'film.mp4'
        shutil.copyfile((base/text_field(spec,'file')).resolve(strict=True),root/video)
        films.append(dict(id=p['id'],title=p['title'],credit=p['source']+' · '+p['license'],video=video,
                          editor=folder+'editor.html',player=folder+'release.html',project=folder+'project.svgrig.json',
                          **{key:spec[key] for key in options if key in spec}))
    if not films:return
    config=dict(title=title,cli='source/studio/cli.mjs',links=[['返回工程库','index.html']],films=films)
    result=subprocess.run(['node',str(HERE/'build-films.mjs'),str(root/'films.html')],
                          input=json.dumps(config),capture_output=True,text=True,encoding='utf8')
    if result.returncode:raise ValueError('放映页生成失败\n'+result.stderr)
    checked={item['id']:item for item in json.loads(result.stdout)}
    for project in projects:
        if project['id'] in checked:project['movie']=checked[project['id']]


def dependencies(root):
    requirements='source/studio/vision/requirements.txt';weights='source/studio/vision/weights.py'
    return {'offlineEditorPlayer':{'runtime':'支持离线 ES 模块 import map 的 Chromium 浏览器','externalNetwork':False},
            'commandLine':{'runtime':'Node.js 22+','npmPackages':[]},
            'releaseBuilder':{'runtime':'Python 3.11+ 与 Node.js 22+，含建模工具时使用 Node.js 24',
                              **({'movie':['FFmpeg','FFprobe']} if (root/'films.html').is_file() else {})},
            'localDisplayExport':{'runtime':'Python、Playwright 与 Chrome','externalNetwork':False},
            'capture':{'runtime':['Python','Playwright','Chrome'],'video':['FFmpeg'],'verification':['FFprobe','Pillow']},
            'optionalVision':{'requirementsFile':requirements,'packages':(root/requirements).read_text(encoding='utf-8').split(),
                              'weightURLsAndHashes':weights,'cacheEnvironment':'PUPPET_MODEL_DIR','weightsBundled':False},
            'optionalAnimeParsing':{'sourceAndWeights':'source/studio/vision/anime-see-through.json','assetVerifier':'source/studio/vision_anime_assets.py',
                                    'cacheEnvironment':'PUPPET_ANIME_DIR','pythonEnvironment':'SVG_STUDIO_ANIME_PYTHON','weightsBundled':False},
            'materialFusion':{'coefficients':'source/studio/vision/material-fusion-v1.json','adjacentCoefficients':'source/studio/vision/material-fusion-adjacent-v2.json','requires':['optionalVision','optionalAnimeParsing']},
            'optionalExternalReaders':{'compatibilityDocument':'source/studio/interop.md','redistributedSDK':False}}


def prompt_section(root):
    guide=(root/'source'/AI_GUIDE).read_text(encoding='utf-8')
    prompts=re.findall(r'^## ([^\n]+)\n\n```text\n(.*?)\n```$',guide,re.M|re.S)
    if not prompts or len(prompts)!=guide.count('```text'):
        raise ValueError(f'请检查 {AI_GUIDE} 的提示词标题和文本块')
    fields=''.join(f'<label>{html.escape(title)}<textarea readonly onclick="this.select()">{html.escape(body)}</textarea></label>'
                   for title,body in prompts)
    return f'''<details><summary>交给智能体拆图、绑定或修复遮挡</summary>
<p>把原画、分层 SVG 或已保存的工程和解压后的 source 目录交给能读图、操作文件的智能体。
点击一段文字全选，按 Ctrl+C 复制。离线页面不会向外发送画稿。</p>
<p><a href="source/svg-live2d/SKILL.md">打开技能说明</a> · <a href="source/{BINDING_GUIDE}">查看绑定与试摆示例</a> · <a href="source/studio/AI制作.md">短指令与局部返修</a></p>
{fields}</details>'''


def project_card(project):
    folder='projects/'+project['id']
    name,_,subject=html.escape(project['title']).partition(' · ')
    image=next((a['file'] for a in project['assets'] if Path(a['file']).suffix.lower() in {'.svg','.png'}),None)
    art=f'<img src="{folder}/{quote(image)}" alt="">' if image else ''
    return f'''<article><div class="identity">{art}<div><h3>{name}</h3><p>{subject}</p></div></div>
<nav aria-label="{name}"><a href="{folder}/editor.html">打开编辑器</a>
<a href="{folder}/player.html">播放动画</a><a href="{folder}/project.svgrig.json" download>保存工程文件</a></nav></article>'''


def modeling_section(tools):
    cards=''.join(f'''<a class="lab" href="modeling/{tool['id']}.html">
        <div class="sample"><img src="modeling/{tool['id']}.svg" alt=""></div>
        <div><h3>{tool['title']} <span aria-hidden="true">↗</span></h3><p>{tool['hint']}</p></div></a>''' for tool in tools)
    return f'''<section id="tools"><h2>建模试摆</h2>
    <p>选择一个部位试摆。示例参数和复建脚本随包提供。</p>
    <div class="grid">{cards}</div></section>'''


def showcase(has_labs):
    labs='<a href="#tools">试用建模工具</a>' if has_labs else ''
    return f'''<section class="intro"><div class="description">
    <strong>《绝区零》　/　动画示例</strong>
    <h2>千夏 <span>六秒循环</span></h2>
    <p>身体前倾时，双翼跟着摆动。看特写里交叠的手指，还有随发束移动的发夹。</p>
    <nav>{labs}<a href="#projects">打开示例工程</a></nav>
    <small>千夏仅作动画展示，下方另有可编辑的角色工程。</small></div>
    <div class="frames"><img src="source/examples/previews/sunna-v14.gif" alt="千夏全幅动作">
    <img src="source/examples/previews/sunna-v14-detail.gif" alt="手部和表情特写"></div></section>'''


def landing(root,title,entries,*,has_films=False):
    first=entries[0]['id']
    has_labs=(root/'modeling').is_dir()
    intro=showcase(has_labs) if (root/'source/examples/previews/sunna-v14.gif').is_file() else ''
    tools=modeling_section(read_tools(root/'source')) if has_labs else ''
    instructions=('建模试摆可直接打开，不需要安装 Node.js。要调整角色参数再生成样例，使用 Node.js 24，在 source 目录运行 '
                  'node modeling/rebuild.mjs --input modeling/example --out 新角色。详见 source/modeling/README.md。'
                  '六个独立技能分别在 source/svg-live2d 和五个 source/svg-live2d- 开头的目录中。\n\n' if has_labs else '')
    cards=''.join(project_card(p) for p in entries)
    paths=['projects/'+p['id']+'/project.svgrig.json' for p in entries]
    downloads=subprocess.run(['node',str(HERE/'pack-downloads.mjs'),str(root)],
                             input=json.dumps(paths),capture_output=True,text=True,encoding='utf8',check=True).stdout
    heading=html.escape(title)
    films='<a href="films.html">放映室 · 逐帧回编</a>' if has_films else ''
    (root/'index.html').write_text(f'''<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>{heading}</title>
<link rel="stylesheet" href="source/studio/launcher.css">
<header><div><h1>SVG Live2D Studio</h1>{films}<a href="使用说明.txt">使用说明</a></div></header>
<main>{intro}{tools}
<section id="projects"><h2>{'示例工程' if intro else heading}</h2>
<p>打开编辑器，修改图层与动作，再从「导出动画」保存画面或导出 Spine 4.2 动画。</p>
<div class="projects grid">{cards}</div></section>
{prompt_section(root)}
<aside><b>已有视频或 GIF？</b> 在 Windows 双击包内的「成片转Spine.cmd」可转换为逐帧版。所需环境见<a href="使用说明.txt">使用说明</a>。网页内导出工程无需安装工具。</aside></main>
<footer><a href="manifest.json">素材来源与校验清单</a><a href="source/LICENSE">代码许可</a><a href="source/docs/RIGHTS.md">素材与第三方声明</a></footer>{downloads}</html>''',encoding='utf-8',newline='\n')
    (root/'使用说明.txt').write_text(f'''{title}

解压全部文件，用 Chrome 或 Edge 打开 index.html，选择工程的编辑器或播放器。页面、模块、可编辑 SVG、绑定和已登记的资源都在本地。编辑后点击“保存工程”，可用“打开工程”读回下载的 JSON。

{instructions}智能体拆图、绑定与补画的提示词见 source/{AI_GUIDE}。可以将 source/svg-live2d 整个目录复制到项目的 .agents/skills/ 下，也可直接请智能体读取 source/svg-live2d/SKILL.md。请保留 source/studio 供工程命令使用。六图脚本使用 Python、NumPy、OpenCV 和 Pillow。离线页面本身不连接 AI 服务。

编辑器顶部的「导出动画」支持 Spine 4.2 逐帧保真与可编辑骨架。解压导出包后，在 Spine 中选择「导入数据」，打开 skeleton.json，保留同级 images 文件夹。

已有 MP4、WebM、GIF 或 Studio PNG 序列 ZIP 时，在 Windows 双击「成片转Spine.cmd」选择文件，或直接将文件拖到该入口。拖入时在原文件旁生成 .spine-frames.zip，不覆盖已有文件。成片只保留逐帧画面，不含骨架控制器和音轨。命令入口需要 Python 3.11+、Pillow、Node.js 22+，选取文件需要 Tk，视频和 GIF 还需要 FFmpeg 与 ffprobe。网页中的工程导出无需这些依赖。

程序化编辑使用 Node.js 22 或更新版本。以下命令可在解压目录运行。
node source/studio/cli.mjs info projects/{first}/project.svgrig.json
node source/studio/cli.mjs sample projects/{first}/project.svgrig.json 1
node source/studio/cli.mjs pack projects/{first}/project.svgrig.json rebuilt.html editor

若需进程间联动，运行 node source/studio/cli.mjs serve projects/{first}/project.svgrig.json 4173。该入口将编辑自动写入工程并保留上一版本。双击便携页面可直接预览和下载分块 PNG、PNG 序列与 GIF。本机 Studio 的默认舞台合成和文件导出命令使用 Python、Playwright 与 Chrome。导出 MP4 还需 FFmpeg。见 source/studio/export.md。

manifest.json 记录每个工程的来源、素材许可说明、修订号和各文件的 SHA-256。源代码、各角色素材的来源与许可分别按其原始说明处理。校验工具见 source/studio/test_release.py。

可选视觉分析的 Python 源码和依赖清单位于 source/studio/vision。外部模型权重需按相关组件说明单独获取。矩阵及研究记录所引用的历史示例和附件可在源码仓库核对。
https://github.com/YYY-ZSJ/svg-live2d/tree/main/studio/examples
https://github.com/YYY-ZSJ/svg-live2d/tree/main/examples
''',encoding='utf-8',newline='\n')


def write_archive(root, archive):
    with zipfile.ZipFile(archive,'x',compression=zipfile.ZIP_DEFLATED,compresslevel=7) as z:
        for file in sorted(p for p in root.rglob('*') if p.is_file()):
            info=zipfile.ZipInfo(file.relative_to(root).as_posix(),(1980,1,1,0,0,0))
            info.create_system=3
            info.external_attr=0o100644<<16
            z.writestr(info,file.read_bytes(),compress_type=zipfile.ZIP_DEFLATED,compresslevel=7)


def build(profile,destination):
    profile=Path(profile).resolve(strict=True);destination=Path(destination).resolve();destination.parent.mkdir(parents=True,exist_ok=True)
    config=json.loads(profile.read_text(encoding='utf-8-sig'));title=text_field(config,'title');entries=config.get('projects')
    if not isinstance(entries,list) or not entries:raise ValueError('发行清单需包含至少一个工程')
    with tempfile.TemporaryDirectory(dir=destination.parent) as tmp:
        root=Path(tmp)/'package';root.mkdir();used=set()
        modeling=config.get('modeling',False)
        if not isinstance(modeling,bool):raise ValueError('modeling 需为布尔值')
        copy_source(root, modeling)
        if modeling:build_labs(root)
        if config.get('showcase') is not None:
            if config['showcase']!='sunna-v14':raise ValueError('未登记的启动页示例')
            copy_showcase(root)
        packaged=[pack_project(root,profile.parent,item,project_id(item,used)) for item in entries]
        landing(root,title,packaged,has_films=any('movie' in item for item in entries))
        package_films(root,profile.parent,title,entries,packaged)
        hashes={p.relative_to(root).as_posix():digest(p) for p in root.rglob('*') if p.is_file()}
        write_json(root/'manifest.json',{'format':FORMAT,'version':1,'title':title,'projects':packaged,'dependencies':dependencies(root),'files':hashes})
        archive=Path(tmp)/'build.zip'
        write_archive(root,archive)
        os.replace(archive,destination)
    return {'zip':str(destination),'sha256':digest(destination),'projects':[p['id'] for p in packaged]}


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('profile',type=Path);parser.add_argument('output',type=Path)
    args=parser.parse_args();print(json.dumps(build(args.profile,args.output),ensure_ascii=False,indent=2))
