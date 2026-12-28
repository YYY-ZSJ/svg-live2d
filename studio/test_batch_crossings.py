"""两种局部换序对照 SVG、透明背景、独立窗口和工作线程。"""
import argparse
import json
import subprocess
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image
from benchmark_batch import HERE,FLAGS,sync_playwright
from test_batch_browser import INIT,compare
from test_batch_parts import TEST
from test_batch_parallel import CHECK
from test_crossing_order import prepare as hair
from test_crossing_span import prepare as sleeve

steps=[(t,'') for t in (0,.125,.375,.25,.25,.5,.5)]

def prepare(tmp,name):
    if name in ('hair-hand','separate-layers'):
        src=HERE/'examples'/'hair-hand-evidence'/f'{name}.svgrig.json'
        return build(tmp,name,src)
    if name in ('matte','projected'):
        src=hair(tmp)[1]
        if name=='matte':
            return build(tmp,name,src)
        m=json.loads(src.read_bytes())
        rig=m['rig']
        rig['parameters']['yaw']={'min':-40,'max':40}
        m['pose']['yaw']=0
        rig['projection']['yaw']='yaw'
        rig['surfaces'][0]['depth']=23
        rig['surfaces'][1]['depth']=-15
        rig['strands']=[dict(target='sleeve',root=[14,76],tip=[224,76],yawGain=.43,pitchGain=0)]
        rig['forms'].append(dict(id='sleeve-move',target='sleeve',axes=[dict(parameter='turn',keys=[-1,0,1])],
            keys=[dict(at=[t],value=dict(move=[14*t,6*t])) for t in (-1,1)]))
        rig['occlusion'][0]['region']=[44,49,90,61]
        m['animation']['tracks']['yaw']=[[0,0,'linear'],[.5,33,'linear'],[1.5,-33,'linear'],[2,0]]
    elif name=='hair':
        src=hair(tmp)[0]
        m=json.loads(src.read_bytes())
        m['rig']['crossings']=[dict(id='swap'+str(i),lower='lock',upper='sleeve',parent='scene',
            parameter='turn',range=r,region=[120*i,0,120,160]) for i,r in enumerate([[.25,1],[-1,-.25]])]
    else:
        src=sleeve(tmp)[1]
        m=json.loads(src.read_bytes())
        m['animation']['tracks']['offset']=[[0,0,'linear'],[.5,1,'linear'],[2,0]]
        m['rig']['crossings'].append(dict(id='patch',lower='blue',upper='red',parent='hill',
            parameter='t',range=[.7,1],region=[105,38,76,60]))
    src.write_text(json.dumps(m),encoding='utf8')
    return build(tmp,name,src)

def build(tmp,name,src):
    target=tmp/name
    subprocess.run(['node',HERE/'cli.mjs','sdk',src,target],check=True,stdout=subprocess.DEVNULL)
    return (target/'index.html').as_uri()

def check_order(out):
    # Sample the two translucent intersections away from antialiased edges.
    for i,expected in enumerate([(0,0),(1,0),(1,0),(1,0),(0,0),(0,1),(0,0)]):
        for mode in ['svg','gl']:
            with Image.open(out/f'hair-1-{i}-{mode}.png') as img:
                pair=np.asarray(img.convert('RGBA'))[153,[95,375]]
            assert (pair[:,2]>pair[:,0]).tolist()==list(expected),(i,mode,pair)
            assert np.all((pair[:,3]>=228)&(pair[:,3]<=232)),(i,mode,pair)

def check_matte(out):
    # Opacities .65 and .72. The foreground is first used as a travelling matte,
    # then painted behind what remains of the subject.
    for i,u in enumerate([0,.25,1,.5,0,-1,0]):
        for mode in ['svg','gl']:
            with Image.open(out/f'matte-1-{i}-{mode}.png') as img:
                alpha=np.asarray(img.convert('RGBA'))[153,[95,375],3]
            weight=abs(u)**2*(3-2*abs(u))
            for j,v in enumerate(alpha):
                w=weight if (j==0)==(u>=0) else 0
                expected=255*(.65+.35*.72*(1-.65*w))
                assert abs(v-expected)<=2,(i,mode,j,v,expected)

def check(browser,html,name,out):
    def open_page(size):
        page=browser.new_page(viewport=dict(zip(['width','height'],size)))
        page.goto(html)
        page.wait_for_function('!!window.svgLive2D')
        return page
    rows=[]
    for n in (1,4):
        page=open_page((480,320))
        page.evaluate(INIT,n)
        for i,step in enumerate(steps):
            state=page.evaluate('s=>frame(...s)',step)
            assert not state['errors'] and state['stats']['count']==n,state
            rows.append(compare(page,f'{name}-{n}-{i}',out if n==1 else None))
        assert page.evaluate('done()')==0
        page.close()
    worst={k:max(s[k] for s in rows) for k in rows[0]}
    print(name,worst,flush=True)
    assert worst['mae']<2 and worst['strong']<.025 and worst['alphaStrong']<.01,name
    if name=='hair':
        check_order(out)
    if name=='matte':
        check_matte(out)
    page=open_page((397,253))
    multi=page.evaluate(TEST,dict(name='cross',sampling='mipmap'))
    page.close()
    page=open_page((480,320))
    parallel=page.evaluate(CHECK,[steps,4,2])
    page.close()
    return dict(name=name,frames=len(rows),worst=worst,parallel=parallel,composition=multi)

def original(browser,html,name,out):
    page=browser.new_page(viewport={'width':1024,'height':768},device_scale_factor=1)
    page.goto(html)
    page.wait_for_function('!!window.svgLive2D')
    page.evaluate(INIT,1)
    rows=[]
    for frame in range(49):
        state=page.evaluate('t=>frame(t,"")',1/24 if frame else 0)
        assert not state['errors'],state['errors']
        keep=out if frame in [0,12,24,36] else None
        rows.append(compare(page,f'{name}-{frame}',keep))
    assert page.evaluate('done()')==0
    page.close()
    worst={k:max(s[k] for s in rows) for k in rows[0]}
    print(name,worst,flush=True)
    assert worst['mae']<2 and worst['strong']<.025 and worst['alphaStrong']<.01,name
    return dict(name=name,frames=len(rows),worst=worst,stats=state['stats'])

def run(out,software,art,mattes):
    out.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as folder:
        cases=('hair-hand','separate-layers') if art else ('matte','projected') if mattes else ('hair','sleeve')
        pages={name:prepare(Path(folder),name) for name in cases}
        run_cases(out,pages,software,original if art else check)

def run_cases(out,cases,software,verify):
    with sync_playwright() as api:
        browser=api.chromium.launch(channel='chrome',args=FLAGS if software else [f for f in FLAGS if f!='--disable-gpu'])
        report=dict(chrome=browser.version,software=software,results=[])
        for name,html in cases.items():
            report['results'].append(verify(browser,html,name,out))
            (out/'report.json').write_text(json.dumps(report,indent=2),encoding='utf8')
        browser.close()

if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('output',type=Path)
    ap.add_argument('--software',action='store_true')
    kind=ap.add_mutually_exclusive_group()
    kind.add_argument('--art',action='store_true')
    kind.add_argument('--mattes',action='store_true')
    args=ap.parse_args()
    run(args.output,args.software,args.art,args.mattes)
