"""Cut a registered OpenMoji hair outline, retaining the rest of the author's complete drawing."""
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
from prepare_continuation_cases import NS,split_case
from prepare_full_strand_scene import save_svg
from score_hair_continuations import write_json

STUDY=HERE/'examples/continuation-evidence/native-pairs'
FRACTIONS=(.10,.36,.70)
SIDE=576
VIEW=[0,0,72,72]


def prepare(out):
    out.mkdir(parents=True,exist_ok=True)
    file=STUDY/'openmoji.svg'
    spec=json.loads((STUDY/'protocol.json').read_bytes())['independent']
    if hashlib.sha256(file.read_bytes()).hexdigest()!=spec['sha256']:raise ValueError('独立原画与登记不符')
    protocol={'view':VIEW,'pixels':[SIDE,SIDE],'maskAlpha':128,'minimumVisibleRunPx':4,'visibleSamplingPx':.5}
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
        page=browser.new_page(viewport={'width':SIDE,'height':SIDE},device_scale_factor=1)
        page.goto(file.as_uri())
        points,centers=page.evaluate("""fractions=>{
          const path=document.getElementById('line').children[5],len=path.getTotalLength(),n=Math.ceil(len*16);
          const xy=t=>{const p=path.getPointAtLength(t*len);return [p.x,p.y];};
          return [Array.from({length:n+1},(_,i)=>xy(i/n)),fractions.map(xy)];
        }""",list(FRACTIONS))
        front_file=Path(tmp)/'front.svg'
        for i,center in enumerate(centers):
            front=ET.Element(NS+'svg',{'viewBox':'0 0 72 72','width':str(SIDE),'height':str(SIDE)})
            screen=ET.SubElement(front,NS+'circle',{'id':'front','cx':str(center[0]),'cy':str(center[1]),'r':'2.2','fill':'#587781'})
            save_svg(front,front_file);page.goto(front_file.as_uri());page.reload()
            alpha=np.asarray(Image.open(io.BytesIO(page.screenshot(omit_background=True))).convert('RGBA'))[:,:,3]
            entries,truth=split_case(protocol,{}, {'source':np.array(points)},alpha)
            tree=ET.parse(file).getroot();layer=tree.find(NS+'g[@id="line"]');original=layer[5]
            layer.remove(original)
            pieces=[]
            for j,(_,_,xy,_) in enumerate(entries):
                node=copy.deepcopy(original);node.set('id',f'ink-{j}')
                node.set('d','M'+'L'.join(' '.join(f'{z:.5f}' for z in p) for p in xy))
                layer.insert(5+j,node);pieces.append(node)
            tree.append(copy.deepcopy(screen))
            dest=out/f'arc-{i+1}';dest.mkdir(exist_ok=True)
            save_svg(tree,dest/'scene.svg');write_json(dest/'reference.json',truth)
            if i==1:
                patch=ET.Element(NS+'g',{'id':'negative-controls'})
                patch.append(ET.Element(NS+'rect',{'width':'72','height':'72','fill':'white'}))
                for j,item in enumerate(pieces):
                    n=copy.deepcopy(item);n.set('id',f'no-change-{j}');n.set('stroke','white');patch.append(n)
                tree.insert(0,patch);save_svg(tree,dest/'same-paint.svg')
    return out


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('out',type=Path)
    prepare(parser.parse_args().out.resolve())
