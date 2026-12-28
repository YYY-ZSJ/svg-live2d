"""Cut complete original strokes by an observed alpha mask. A private file retains the hidden stroke samples."""
import argparse
import copy
import hashlib
import io
import json
import tempfile
import xml.etree.ElementTree as ET
from pathlib import Path

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
from observe import HERE,browser_for

DIR=HERE/'examples/continuation-evidence'
NS='{http://www.w3.org/2000/svg}'
ET.register_namespace('',NS[1:-1])
ET.register_namespace('xlink','http://www.w3.org/1999/xlink')
def write(path,data):path.write_text(json.dumps(data,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf8',newline='\n')

def capture_inputs(browser,r):
    original=HERE/r['source']
    assert hashlib.sha256(original.read_bytes()).hexdigest()==r['sourceSha256']
    page=browser.new_page();page.goto(original.as_uri())
    dx=r['pixels'][0]/r['view'][2]
    # Native lengths/coordinates of the source author's paths, in layer-local user units.
    lines=page.evaluate('''([ids,step])=>Object.fromEntries(ids.map(id=>{
      const e=document.getElementById(id),L=e.getTotalLength(),n=Math.ceil(L/step);
      return [id,Array.from({length:n+1},(_,i)=>{const p=e.getPointAtLength(L*i/n);return [p.x,p.y]})];}))''',[r['strokes'],r['visibleSamplingPx']/dx])
    page.goto((HERE/r['hand']).as_uri());box=page.eval_on_selector('#'+r['handId'],'e=>{const b=e.getBBox();return [b.x+b.width/2,b.y+b.height/2]}')
    page.close();return {k:np.array(v) for k,v in lines.items()},box

def new_scene(r):
    w,h=r['pixels'];return ET.Element(NS+'svg',{'viewBox':' '.join(map(str,r['view'])),'width':str(w),'height':str(h),'id':'drawing'})

def occluder(r,c,center):
    root=new_scene(r)
    if 'rect' in c:
        attrs=dict(zip(['x','y','width','height'],map(str,c['rect'])))
        ET.SubElement(root,NS+'rect',{**attrs,'id':'screen','fill':'#916e64'});return root
    hand_source=ET.parse(HERE/r['hand']).getroot()
    original=next(e for e in hand_source.iter() if e.get('id')==r['handId'])
    x,y=c['center'];a=c['angle'];k=c['scale'];cx,cy=center
    group=ET.SubElement(root,NS+'g',{'id':'screen','transform':f'translate({x} {y}) rotate({a}) scale({k}) translate({-cx} {-cy})'})
    # This test relights all hand paths in one flat color while keeping their originally painted geometry and alpha.
    hand=copy.deepcopy(original)
    for e in hand.iter():
        if e.tag!=NS+'path':continue
        for key in ('fill','stroke'):
            if key in e.attrib and e.get(key)!='none':e.set(key,'#916e64')
    group.append(hand);return root

def split_case(r,c,lines,alpha):
    x,y,w,h=r['view'];W,H=r['pixels'];scale=np.array([W/w,H/h])
    entries=[];truth=[]
    for source,xy in lines.items():
        at=(xy-[x,y])*scale;px=np.floor(at).astype(int).clip([0,0],[W-1,H-1])
        visible=alpha[px[:,1],px[:,0]]<r['maskAlpha']
        marks=np.flatnonzero(np.r_[True,visible[1:]!=visible[:-1],True]);runs=[]
        for start,end in zip(marks[:-1],marks[1:]):
            if not visible[start] or (end-start-1)*r['visibleSamplingPx']<r['minimumVisibleRunPx']:continue
            key=f'{source}/{start}';entries.append((key,source,xy[start:end],at[start:end]));runs.append((key,start,end))
        for (a,_,i),(b,j,_) in zip(runs,runs[1:]):
            if visible[i:j].any():continue
            truth.append({'from':a,'to':b,'source':source,'hiddenPx':at[i-1:j+1].round(3).tolist()})
    # Spatial sorting has no stroke or pair labels and is fixed before either association method runs.
    entries.sort(key=lambda v:tuple(v[3][0]));alias={v[0]:i for i,v in enumerate(entries)}
    for row in truth:
        row['ends']=[[alias[row.pop('from')],1],[alias[row.pop('to')],0]]
    return entries,truth

def build(r,out):
    out.mkdir(parents=True,exist_ok=True)
    tree=ET.parse(HERE/r['source']).getroot()
    original={e.get('id'):e for e in tree.iter() if e.get('id')}
    with sync_playwright() as api,browser_for(api) as browser,tempfile.TemporaryDirectory() as tmp:
        lines,center=capture_inputs(browser,r)
        W,H=r['pixels'];pg=browser.new_page(viewport={'width':W,'height':H},device_scale_factor=1)
        for c in r['cases']:
            dest=out/c['id'];dest.mkdir(exist_ok=True);front=occluder(r,c,center)
            f=Path(tmp)/(c['id']+'.svg');ET.ElementTree(front).write(f,encoding='utf-8',xml_declaration=True)
            pg.goto(f.as_uri());alpha=np.array(Image.open(io.BytesIO(pg.screenshot(omit_background=True))).convert('RGBA'))[:,:,3]
            Image.fromarray(alpha).save(dest/'occluder.png')
            entries,truth=split_case(r,c,lines,alpha);art=new_scene(r)
            # Preserve only referenced gradient definitions; the scoring source paths never enter the blind input.
            defs=ET.SubElement(art,NS+'defs');needed={e.get('stroke')[5:-1] for e in [original[id] for id in r['strokes']] if e.get('stroke','').startswith('url(#')}
            done=set()
            while needed:
                key=min(needed);needed.remove(key)
                if key in done:continue
                e=copy.deepcopy(original[key]);done.add(key);defs.append(e)
                for a,v in e.attrib.items():
                    if a.rsplit('}',1)[-1]=='href' and v.startswith('#'):needed.add(v[1:])
            records=[]
            for i,(_,src,xy,at) in enumerate(entries):
                attrs={k:v for k,v in original[src].attrib.items() if k not in ('id','d')}
                points=[' '.join(f'{z:.4f}' for z in p) for p in xy]
                ET.SubElement(art,NS+'path',{**attrs,'id':f'ink-{i}','d':'M'+'L'.join(points)})
                records.append({'id':i,'pointsPx':at.round(3).tolist(),'target':f'ink-{i}'})
            for e in front:art.append(copy.deepcopy(e))
            ET.ElementTree(art).write(dest/'visible.svg',encoding='utf-8',xml_declaration=True)
            write(dest/'visible.json',records);write(dest/'hidden-reference.json',truth)
            print(c['id'],len(records),'visible pieces',len(truth),'hidden pairs')
        pg.close()

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('out',type=Path)
    p.add_argument('--protocol',type=Path,default=DIR/'protocol.json');args=p.parse_args()
    build(json.loads(args.protocol.read_bytes()),args.out)
