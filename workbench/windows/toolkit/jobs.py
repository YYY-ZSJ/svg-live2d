"""桌面文件任务。网页只选择任务和内置案例，输入来自 Windows 原生对话框。"""
import json
import os
from pathlib import Path
import subprocess
import tempfile

import app
import winfiles

COMMAND = [app.RUNTIME/'python/python.exe','-B','-X','utf8',Path(__file__).with_name('atelier.py')]
# 任务标题、依次选择的文件。所有输出名称均由本机决定。
ACTIONS = {
    'make': ('制作校样',('project',)),
    'release': ('导出成片',('project',)),
    'image-make': ('含位图校样',('rig',)),
    'image-release': ('含位图成片',('rig',)),
    'psd': ('分层 PSD',('psd',)),
    'frames': ('成片转 Spine',('film',)),
    'stream': ('本机直播台',('rig',)),
    'sdk': ('Web 播放库',('rig',)),
    'review': ('画稿比对',('svg','picture')),
    'split': ('拆分六图',('picture','json','json')),
    'gif': ('循环 GIF',('video',)),
    'example': ('水晶示范工程',()),
    'surfaces': ('松风铃表面动画',()),
    'summon': ('星枭登场',()),
    'skills': ('Studio 项目技能',()),
    'model': ('建模复建',()),
    'doctor': ('运行环境',()),
    'check': ('文件校验',()),
}
SPLIT_PROMPTS = ['选择参考原画','选择部件标注 JSON','选择发缕标注 JSON']

def execute(*args):
    result = subprocess.run([*COMMAND,*args],stdout=subprocess.PIPE,stderr=subprocess.STDOUT,
                            encoding='utf8',errors='replace',cwd=app.ROOT,env=app.environment(),
                            creationflags=subprocess.CREATE_NO_WINDOW)
    if result.returncode:
        raise ValueError(result.stdout[-1050:].strip() or '任务失败，请检查输入文件')
    return result.stdout.strip()

def run_task(name,inputs,dest):
    if name in ('make','release','psd','image-make','image-release'):
        opts = ['--release'] if name.endswith('release') else []
        if name.startswith('image-'):
            opts.append('--with-images')
        data = json.loads(execute('make',inputs[0],'--out',dest,*opts))
        return {key:data[key] for key in ('editor','player','sheet','movie','gif','layers') if key in data}
    if name=='skills':
        execute('skills','export','--out',dest)
        return {}
    if name=='model':
        execute('model','rebuild','--out',dest,'--all')
        return {}
    if name=='surfaces':
        execute('surfaces','demo','--out',dest)
        return {'sheet':'compare.png','movie':'loop.mp4'}
    if name=='example':
        execute('init',dest)
        execute('still',dest,'0','0.5','--out',dest/'校样')
        return {'sheet':'校样/t_0.png'}
    dest.mkdir()
    if name=='stream':
        execute('studio','stream',inputs[0],dest/'直播.html')
        return {'stream':'直播.html'}
    if name=='sdk':
        execute('studio','sdk',inputs[0],dest/'web')
        return {'demo':'web/index.html'}
    if name=='summon':
        execute('summon','compose','--demo','--out',dest/'星枭.mp4')
        return {'movie':'星枭.mp4'}
    if name=='frames':
        execute('frames',inputs[0],'--out',dest/'Spine逐帧.zip')
        return {}
    if name=='gif':
        execute('gif',inputs[0],dest/'循环.gif')
        return {'gif':'循环.gif'}
    if name=='split':
        execute('split',*inputs,dest)
        return {}
    if name=='review':
        execute('review',*inputs,'--out',dest)
        return {}
    raise ValueError('未知任务')

def available(base,name):
    target = base/name
    number = 2
    while target.exists():
        target = base/(name+f' ({number})')
        number += 1
    return target

def create_job(name,inputs,base):
    label,_ = ACTIONS[name]
    if name in ('doctor','check'):
        return {'message':execute(name)}, {}
    base.mkdir(parents=True,exist_ok=True)
    title = inputs[0].stem.removesuffix('.svgrig').removesuffix('.scene') if inputs else ''
    stem = (title[:52]+' · ' if title else '') + label
    result = available(base,stem)
    with tempfile.TemporaryDirectory(prefix='校验-',dir=base) as temp:
        stage = Path(temp)/result.name
        outputs = run_task(name,inputs,stage)
        for file in outputs.values():
            path = (stage/file).resolve()
            if not path.is_relative_to(stage.resolve()) or not path.is_file() or not path.stat().st_size:
                raise ValueError('没有得到预期输出 '+file)
        stage.rename(result)
    ready = {'folder':result,**{k:result/p for k,p in outputs.items()}}
    return {'message':'已保存至 '+str(result),'open':list(ready)}, ready

def pick_inputs(name,case_id):
    if name not in ACTIONS:
        raise ValueError('任务不可用')
    if case_id:
        if name not in ('make','release'):
            raise ValueError('该任务需要你选择原稿')
        lib = app.ROOT/'Library'
        catalog = json.loads((lib/'catalog.json').read_bytes())
        for row in catalog['items']:
            if row['id']==case_id:
                path = (lib/row['project']).resolve(strict=True)
                if path.is_relative_to(lib) and path.suffix=='.json':
                    return [path]
        raise ValueError('无此案例')
    files = []
    for i, kind in enumerate(ACTIONS[name][1]):
        path = winfiles.choose_file(kind, SPLIT_PROMPTS[i] if name=='split' else None)
        if not path:
            return None
        files.append(path)
    return files
