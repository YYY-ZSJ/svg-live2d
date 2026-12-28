"""Prepare the registered full-body author comparison in its original portrait camera."""
import argparse
import copy
import hashlib
import json
from pathlib import Path
import xml.etree.ElementTree as ET

import numpy as np
from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import HERE,browser_for
from prepare_continuation_cases import NS,split_case
from score_hair_continuations import write_json
from test_export_media import pixels

STUDY=HERE/'examples/continuation-evidence/paired-material'
SIDE=864
SAMPLE="""([view,size,target,fraction])=>{
  const svg=document.documentElement,path=document.getElementById(target);
  svg.setAttribute('viewBox',view.join(' '));svg.setAttribute('width',size[0]);svg.setAttribute('height',size[1]);
  svg.setAttribute('preserveAspectRatio','none');
  const matrix=svg.getScreenCTM().inverse().multiply(path.getScreenCTM()),screen=path.getScreenCTM();
  const at=t=>path.getPointAtLength(path.getTotalLength()*t).matrixTransform(matrix);
  const screenScale=Math.max(Math.hypot(screen.a,screen.b),Math.hypot(screen.c,screen.d));
  const n=Math.ceil(path.getTotalLength()*screenScale*2),box=path.getBoundingClientRect(),mid=at(fraction);
  return {matrix:[matrix.a,matrix.b,matrix.c,matrix.d,matrix.e,matrix.f],
    root:Array.from({length:n+1},(_,i)=>{const p=at(i/n);return [p.x,p.y];}),
    center:[mid.x,mid.y],radiusPx:Math.max(4,.035*Math.min(box.width,box.height)),
    strokeWidthPx:parseFloat(getComputedStyle(path).strokeWidth)*screenScale};
}"""


def split_painted_outline(original,target,fraction,out):
    out.mkdir(parents=True,exist_ok=True)
    view=import_project(original)['view'];size=[int(round(view[2]*SIDE/view[3])),SIDE]
    tree=ET.parse(original).getroot()
    tree.set('viewBox',' '.join(map(str,view)));tree.set('width',str(size[0]));tree.set('height',str(size[1]))
    tree.set('preserveAspectRatio','none')
    with sync_playwright() as api,browser_for(api) as browser:
        page=browser.new_page(viewport={'width':size[0],'height':size[1]},device_scale_factor=1)
        page.goto(original.as_uri());measure=page.evaluate(SAMPLE,[view,size,target,fraction])
        x,y=measure['center'];r=measure['radiusPx']
        front=ET.Element(NS+'ellipse',{'id':'front','cx':str(x),'cy':str(y),'rx':str(r*view[2]/size[0]),
                                        'ry':str(r*view[3]/size[1]),'fill':'#587781'})
        canvas=ET.Element(NS+'svg',{k:tree.get(k) for k in ['viewBox','width','height','preserveAspectRatio']})
        canvas.append(front);mask_file=out/'front.svg'
        mask_file.write_bytes(ET.tostring(canvas,encoding='utf-8',xml_declaration=True))
        page.goto(mask_file.as_uri());alpha=pixels(page.screenshot(omit_background=True))[:,:,3]
    spec={'view':view,'pixels':size,'maskAlpha':128,'minimumVisibleRunPx':4,'visibleSamplingPx':.5}
    entries,truth=split_case(spec,{}, {'source':np.array(measure['root'])},alpha)
    a,b,c,d,e,f=measure['matrix'];inv=np.linalg.inv([[a,c],[b,d]])
    node=next(el for el in tree.iter() if el.get('id')==target)
    parent=next(el for el in tree.iter() if node in list(el));slot=list(parent).index(node)
    for idx,(_,_,xy,_) in enumerate(entries):
        ink=copy.deepcopy(node);ink.set('id','ink-'+str(idx));ink.set('style',ink.get('style')+';fill:none')
        local=(xy-[e,f])@inv.T
        ink.set('d','M'+'L'.join(' '.join(f'{v:.6f}' for v in p) for p in local));parent.insert(slot+1+idx,ink)
    node.set('style',node.get('style')+';stroke:none');tree.append(front)
    (out/'scene.svg').write_bytes(ET.tostring(tree,encoding='utf-8',xml_declaration=True))
    write_json(out/'reference.json',truth)
    write_json(out/'camera.json',{'view':view,'size':size,'sourceStrokeWidthPx':measure['strokeWidthPx'],'screenRadiusPx':r,
                                  'authorFill':target,'originalSource':original.name,'registeredAuthorFraction':fraction})
    return out


def prepare(out):
    original=STUDY/'ftolosa.svg';protocol=json.loads((STUDY/'protocol.json').read_bytes())
    assert hashlib.sha256(original.read_bytes()).hexdigest()==protocol['heldOut']['sha256']
    split_painted_outline(original,'path180',.32,out)
    assert len(json.loads((out/'reference.json').read_bytes()))==1
    return out


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('output',type=Path);prepare(parser.parse_args().output.resolve())
