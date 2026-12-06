"""Replay the scarf in both actual source orders and compare their local composite with the default exports."""
import argparse
import hashlib
import json
import subprocess
import tempfile
import zipfile
from io import BytesIO
from pathlib import Path

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright

from hair_fork_metrics import premul
from observe import HERE, browser_for, open_page, pack
from replay_reviewed_order import baseline_player
from test_export_display import export_bytes
from test_export_media import difference, pixels, truth_page

BASE = '5af5246b29331cf39429e2100c360527da9696c5'
PROJECT = HERE/'examples/creation-evidence/stilg4r.svgrig.json'
SIZE = (576,640)
FPS = 24


def source_orders(browser, work, model, rule):
    model['rig']['crossings']=[]
    def find(node):
        if node[1].get('id')==rule['parent']:return node
        return next((p for child in node[2:] if isinstance(child,list) and (p:=find(child)) is not None),None)
    parent=find(model['source']['svg'])
    views=[]
    for name in ('normal','swapped'):
        if name=='swapped':
            a,b=[next(i for i,n in enumerate(parent[2:],2) if isinstance(n,list) and n[1].get('id')==key)
                 for key in (rule['lower'],rule['upper'])]
            parent[a],parent[b]=parent[b],parent[a]
        file=work/(name+'.json');file.write_text(json.dumps(model),encoding='utf8')
        html=work/(name+'.html');pack(file,html);views.append(truth_page(browser,html,SIZE))
    return views


def coverage(page, rule):
    # This registered fixture is axis-aligned. Measure continuous pixel area from
    # the original parent's transform without consulting either player's masks.
    a,b,c,d,e,f=page.evaluate("""id=>{const m=document.getElementById(id).getScreenCTM();
      return [m.a,m.b,m.c,m.d,m.e,m.f]}""",rule['parent'])
    assert a>0 and d>0 and abs(b)+abs(c)<1e-7
    x,y,w,h=rule['region'];left,top=x*a+e,y*d+f
    ys,xs=np.mgrid[:SIZE[1],:SIZE[0]]
    def fraction(coords,lo,hi):
        return np.clip(np.minimum(coords+1,hi)-np.maximum(coords,lo),0,1)
    return fraction(xs,left,left+w*a)*fraction(ys,top,top+h*d)


def error(image,reference,fraction):
    delta=np.max(abs(np.rint(premul(image))-reference),axis=2)
    return {'peak':int(delta.max()),'over2':int((delta>2).sum()),'over8':int((delta>8).sum()),
            'outsideOver8':int(((delta>8)&(fraction==0)).sum())}


def on_white(rgb):
    return np.rint(np.clip(rgb[:,:,:3]+(255-rgb[:,:,3:]),0,255)).astype('uint8')


def replay(browser,work,out):
    model=json.loads(PROJECT.read_bytes());rule,=model['rig']['crossings']
    previous=baseline_player(work,PROJECT,BASE)
    current=work/'current.html';pack(PROJECT,current,'editor')
    old,now=[truth_page(browser,html,SIZE) for html in (previous,current)]
    normal,reverse=source_orders(browser,work,model,rule)
    editor=open_page(browser,current,(1150,820),False)
    blob=export_bytes(editor,{'width':SIZE[0],'height':SIZE[1],'fps':FPS,'format':'png-sequence','includeEnd':True})
    metrics=[]
    encoder=subprocess.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{SIZE[0]*3}x{SIZE[1]}',
        '-framerate',str(FPS),'-i','-','-c:v','libx264','-crf','17','-pix_fmt','yuv420p','-movflags','+faststart',str(out/'comparison.mp4')],stdin=subprocess.PIPE)
    try:
        with zipfile.ZipFile(BytesIO(blob)) as archive:
            frames=json.loads(archive.read('frames.json'))['frames']
            assert [f['time'] for f in frames]==[i/FPS for i in range(2*FPS+1)]
            for i,f in enumerate(frames):
                reports=[p.evaluate('t=>renderTruth(t)',f['time']) for p in (old,now,normal,reverse)]
                assert all(r['pose']==reports[0]['pose'] for r in reports)
                lo,hi=rule['range'];active=lo<=reports[2]['pose'][rule['parameter']]<=hi
                fraction=coverage(normal,rule)*active
                before,after,front,back=[pixels(p.screenshot(omit_background=True)) for p in (old,now,normal,reverse)]
                reference=np.rint(premul(front)*(1-fraction[:,:,None])+premul(back)*fraction[:,:,None])
                portable=pixels(archive.read(f['name']))
                metrics.append({'time':f['time'],'active':active,'baseline':error(before,reference,fraction),
                    'current':error(after,reference,fraction),'portableVsStage':difference(portable,after)})
                if i==0:initial=after
                if i==len(frames)-1:
                    assert np.array_equal(initial,after)
                    continue
                panel=np.concatenate([on_white(premul(before)),on_white(reference),on_white(premul(after))],axis=1)
                encoder.stdin.write(np.ascontiguousarray(panel).tobytes())
                if f['time']==.375:sample=panel
    finally:
        encoder.stdin.close();status=encoder.wait()
    assert status==0
    ys,xs=np.nonzero(coverage(normal,rule)>.5);x,y=int(xs.mean()),int(ys.mean())
    crop=np.concatenate([sample[y-65:y+65,k*SIZE[0]+x-80:k*SIZE[0]+x+80] for k in range(3)],axis=1)
    Image.fromarray(crop).resize((crop.shape[1]*2,crop.shape[0]*2),Image.Resampling.NEAREST).save(out/'details.png')
    for page in [editor,old,now,normal,reverse]:page.close()
    return metrics


def verify(out):
    out.mkdir(exist_ok=True,parents=True)
    with tempfile.TemporaryDirectory() as temp,sync_playwright() as api,browser_for(api) as browser:
        rows=replay(browser,Path(temp),out)
        report={'baselineCommit':BASE,'projectSha256':hashlib.sha256(PROJECT.read_bytes()).hexdigest(),
                'browser':browser.version,'size':SIZE,'fps':FPS,'loopExact':True,'frames':rows}
    (out/'checks.json').write_text(json.dumps(report,indent=2)+'\n',encoding='utf8',newline='\n')
    peaks={k:{s:max(r[k][s] for r in rows) for s in rows[0][k]} for k in ('baseline','current','portableVsStage')}
    print(json.dumps(peaks))
    assert peaks['baseline']['outsideOver8']>7000 and peaks['portableVsStage']['over2']==0,peaks
    assert peaks['current']['outsideOver8']==0 and peaks['current']['over8']==0,peaks


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('out',type=Path)
    verify(parser.parse_args().out.resolve())
