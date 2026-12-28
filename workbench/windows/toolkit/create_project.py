"""一次建立可重开的项目、编辑页和关键帧。所有写入在新的项目目录内完成。"""
import argparse
import json
import re
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory

import app
from workflow.cache import read_json, save_json, sha
from workflow.projects import create, OUTPUT

STUDIO = app.SOURCE / 'studio'
CLI = STUDIO / 'cli.mjs'
PYTHON = app.RUNTIME / 'python/python.exe'

def task(*args):
    p = subprocess.run(args, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, env=app.environment(),
                       encoding='utf8',errors='replace')
    if p.returncode:
        message = re.sub(r'失败，详见 [^\n]*?\.log\r?\n','失败 · ',p.stdout)
        raise ValueError(message.strip().removeprefix('未完成 ')[-1100:] or f'子进程退出码 {p.returncode}')
    return p.stdout

def scene(source, directory, release):
    directory.mkdir()
    copy = directory / 'project.scene.json'
    shutil.copyfile(source,copy)
    page = directory / 'scene.html'
    info = json.loads(task(app.NODE,CLI,'scene',copy,page))
    frames = sorted({min(info['frames']-1, int(info['frames']*x)) for x in (.1,.5,.9)})
    task(PYTHON,'-B','-X','utf8',STUDIO/'scene_sheet.py',directory,*map(str,frames))
    data = dict(kind='scene',project=copy.name,editor=page.name,sheet='sheet.png',
                frames=info['frames'],fps=info['fps'],samples=frames)
    if release:
        data['movie'] = '作品.mp4'
        task(app.NODE,CLI,'scene-render',copy,directory/data['movie'])
    return data

def prepare_rig(source,model,directory,images):
    from release_assets import collect
    collect(model,source,[])
    if source.suffix.lower()=='.svg':
        create(directory,source)
        rig = directory/'V1/03_动画/工程/project.svgrig.json'
        save_json(rig,model)
    else:
        raw = directory.parent/'输入'/'project.svgrig.json'
        save_json(raw,model)
        create(directory,raw)
        rig = directory/'V1/03_动画/工程'/raw.name
    meta = read_json(directory/'project.json')
    meta['paths']['rig'] = rig.relative_to(directory/'V1').as_posix()
    if images:
        meta['artPolicy']='embedded-images'
    save_json(directory/'project.json',meta)
    return rig

def character(source, model, directory, release, images):
    rig = prepare_rig(source,model,directory,images)
    flow = (PYTHON,'-B','-X','utf8',app.SOURCE/'build.py')
    task(*flow,'preview','--project',directory)
    view = 'V1/'+OUTPUT+'/'
    data = dict(kind='studio', artPolicy='embedded-images' if images else 'vector', project=rig.relative_to(directory).as_posix(),
                editor=view+'Studio.html',player=view+'播放.html',sheet='.build/V1/关键帧.png',
                seconds=model['animation']['duration'])
    if release:
        task(*flow,'release','--project',directory)
        task(*flow,'verify','--project',directory)
        data.update(movie=view+'作品.mp4',gif=view+'作品.gif',checks=view+'核验.json')
    return data

def read_source(source,temp):
    suffix = source.suffix.lower()
    if suffix=='.psd':
        project = temp/'图层.svgrig.json'
        task(app.NODE,CLI,'psd',source,'--out',project,
             '--sheet',temp/'图层.png','--report',temp/'图层.json')
        return read_json(project)
    if suffix=='.svg':
        from import_svg import import_project
        return import_project(source)
    if suffix=='.json':
        return read_json(source)
    raise ValueError('请选分层 SVG、PSD、Studio 工程或分场 JSON。')


def build(source, dest, release=False, images=False):
    source = Path(source).resolve(strict=True)
    dest = Path(dest).resolve()
    if dest.exists():
        raise ValueError('请选择一个新目录，已有内容保持原样。已建工程用 flow preview --project 目录 复做。')
    dest.parent.mkdir(parents=True,exist_ok=True)
    with TemporaryDirectory(dir=dest.parent,prefix='studio-') as temp:
        temp = Path(temp)
        work = temp/'待验收'/dest.name
        work.parent.mkdir()
        model = read_source(source,temp)
        kind = model.get('format') if isinstance(model,dict) else None
        psd = source.suffix.lower()=='.psd'
        if kind=='svg-live2d.scene':
            data = scene(source,work,release)
        elif kind=='svg-live2d.studio':
            data = character(source,model,work,release,images or psd)
        else:
            raise ValueError('未识别为 Studio 角色或分场工程，请选 .svgrig.json 或 .scene.json')
        if psd:
            for key,name in [('layers','图层.png'),('report','图层.json')]:
                (temp/name).rename(work/name)
                data[key]=name
        for key in ('project','sheet','editor','player','movie','gif','checks'):
            if key in data and not (work/data[key]).stat().st_size:
                raise ValueError('空文件 '+data[key])
        data['sha256'] = sha(work/data['project'])
        save_json(work/'打开.json',data)
        work.rename(dest)
    return dict(folder=str(dest), **data)

def main(argv):
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('source',type=Path,help='分层 SVG、PSD、Studio 角色或分场 JSON')
    p.add_argument('--out',type=Path,required=True,help='新的目录，保留原稿')
    p.add_argument('--with-images',action='store_true',help='允许已嵌入的 PNG、JPEG、WebP 图层，逐项核验摘要和解码。PSD 直接启用')
    p.add_argument('--release',action='store_true',help='另导出本地成片。对角色工程，同时锁定当前版本')
    args = p.parse_args(argv)
    print(json.dumps(build(args.source,args.out,args.release,args.with_images),ensure_ascii=False,separators=(',',':')))
