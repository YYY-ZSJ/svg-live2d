"""Check a frozen author's native compound paths against raw SVG browser playback at two sizes."""
import argparse
import hashlib
import json
import math
import re
import subprocess
import tempfile
from pathlib import Path

import numpy as np
from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import HERE,browser_for,open_page,pack
from score_hair_continuations import write_json
from test_export_media import pixels

CASES=HERE/'examples/continuation-evidence/authored-outline/compound/mermaid'
SIZES=(640,1024)
DEFINITIONS={'defs','clipPath','mask','pattern','marker','symbol'}
SEGMENTS="""async ([d,index])=>{
  const {separateSourceContour}=await import('studio/path-subpaths.mjs');
  const {remaining,selected}=separateSourceContour(d,index);return [remaining,selected];
}"""


def candidate_paths(node):
    if not isinstance(node,list) or node[0] in DEFINITIONS:return
    if node[0]=='path' and 'id' in node[1]:
        d=node[1].get('d','');yield len(re.findall('[Mm]',d)),node[1]['id'],d
    for child in node[2:]:yield from candidate_paths(child)


def raw_frames(browser,work,project,name,view):
    svg=work/(name+'.svg')
    subprocess.run(['node',str(HERE/'cli.mjs'),'svg',str(project),str(svg)],check=True,stdout=subprocess.DEVNULL)
    page=browser.new_page(device_scale_factor=1,offline=True);page.goto(svg.as_uri())
    frames={}
    for side in SIZES:
        step=max(view[2:])/side;w,h=[math.ceil(n/step) for n in view[2:]]
        page.set_viewport_size({'width':w,'height':h})
        page.evaluate("""([x,y,step,w,h])=>{const root=document.documentElement;
          root.setAttribute('viewBox',[x,y,w*step,h*step].join(' '));root.setAttribute('width',w);root.setAttribute('height',h);
          root.setAttribute('preserveAspectRatio','none');}""",[view[0],view[1],step,w,h])
        frames[side]=pixels(page.screenshot(omit_background=True))
    page.close();return frames


def matte_score(a,b):
    def black(x):return (x[:,:,:3]*x[:,:,3:]+127)//255
    delta=black(a)-black(b)
    channel=np.maximum(abs(delta),abs(delta-a[:,:,3:]+b[:,:,3:])).max(axis=2)
    return {'max':int(channel.max()),'over2':int((channel>2).sum()),'over8':int((channel>8).sum())}


def verify(out):
    out.mkdir(parents=True,exist_ok=True)
    original=CASES/'source.svg';spec=json.loads((CASES/'registration.json').read_bytes())
    assert hashlib.sha256(original.read_bytes()).hexdigest()==spec['sha256']
    with tempfile.TemporaryDirectory() as t,sync_playwright() as api,browser_for(api) as browser:
        work=Path(t);model=import_project(original);base=work/'base.json';write_json(base,model)
        count,target,d=max(candidate_paths(model['source']['svg']),key=lambda e:e[0]);assert count>=2
        before=raw_frames(browser,work,base,'original',model['view'])
        entry=work/'editor.html';pack(base,entry,'editor');page=open_page(browser,entry,(1050,790),False)
        # A representation-only control: every contour stays in place, as authored.
        old_d=page.evaluate("""async d=>{const {pathSegments}=await import('studio/path-data.mjs');
          return pathSegments(d,{sourceCommands:true}).map(s=>s.type==='M'?'M'+s.end.join(' '):s.raw).join(' ');}""",d)
        control=work/'all-canonical.json';control.write_bytes(base.read_bytes())
        subprocess.run(['node',str(HERE/'cli.mjs'),'apply',str(control),'-'],
                       input=json.dumps({'op':'attr','id':target,'name':'d','value':old_d}).encode(),stdout=subprocess.DEVNULL,check=True)
        canonical=raw_frames(browser,work,control,'all-canonical',model['view'])
        rewrite={str(n):matte_score(before[n],canonical[n]) for n in SIZES}
        marked=[]
        for index in dict.fromkeys([0,(count-1)//2,count-1]):
            new_id='reviewed-contour-'+str(index)
            r=page.evaluate('q=>studio.sourceStroke(q)',{'contour':target,'subpath':index,'pixelSize':640,'splitId':new_id})
            remainder,selected=page.evaluate(SEGMENTS,[d,index])
            command={'op':'batch','commands':[{'op':'duplicate','id':target,'newId':new_id},
                    {'op':'attr','id':target,'name':'d','value':remainder},{'op':'attr','id':new_id,'name':'d','value':selected}]}
            rec=r['separation'];accepted='command' in rec
            if accepted:assert rec['command']['commands']==command['commands']
            project=work/(new_id+'.json');project.write_bytes(base.read_bytes())
            subprocess.run(['node',str(HERE/'cli.mjs'),'apply',str(project),'-'],input=json.dumps(command).encode(),stdout=subprocess.DEVNULL,check=True)
            after=raw_frames(browser,work,project,new_id,model['view'])
            scores={str(n):matte_score(before[n],after[n]) for n in SIZES}
            marked.append({'subpath':index,'A':True,'B':accepted,'observation':r['counts'],
                           'predictedPeak':rec['peak'],'predictedOver2':rec['overTolerance'],'raw':scores})
        page.close()
    result={'source':spec['sha256'],'target':target,'numberOfSubpaths':count,'camera':model['view'],'measureLongSide':640,
            'rawLongSides':SIZES,'allMovesReencodedWithNoSeparation':rewrite,'results':marked,'falseAcceptA':[r['subpath'] for r in marked if r['raw']['1024']['over2']],
            'falseAcceptB':[r['subpath'] for r in marked if r['B'] and r['raw']['1024']['over2']],
            'falseRejectB':[r['subpath'] for r in marked if not r['B'] and not r['raw']['1024']['over2']]}
    write_json(out/'checks.json',result);print(json.dumps(result,ensure_ascii=False))


if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('output',type=Path);verify(ap.parse_args().output.resolve())
