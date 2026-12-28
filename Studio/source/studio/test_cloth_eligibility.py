"""Reproduce the source-only overlap screen used before choosing the fourth author's cape."""
import argparse
from pathlib import Path
import cv2
import numpy as np
from playwright.sync_api import sync_playwright
from cloth_reference import EVIDENCE,write_report
from observe import browser_for
from test_cloth_transfer import read,sha
ROOT=EVIDENCE/'cape'

def overlap(browser,source):
    page=browser.new_page()
    try:
        page.goto(source.as_uri())
        bits=page.evaluate("""()=>{const root=document.documentElement,nodes=[...root.querySelectorAll('path')],owner=13;
          const matrices=nodes.map(n=>root.getCTM().inverse().multiply(n.getCTM()).inverse());
          const w=240,h=320,covered=[];
          for(let i=owner+1;i<nodes.length;i++){
            const overlap=new Uint8Array(w*h);
            for(let y=0;y<h;y++)for(let x=0;x<w;x++){
              const p=new DOMPoint(215+x*.5,248+y*.5);
              if(nodes[owner].isPointInFill(p.matrixTransform(matrices[owner]))&&nodes[i].isPointInFill(p.matrixTransform(matrices[i])))overlap[y*w+x]=1;
            }
            if(overlap.some(Boolean))covered.push([i,Array.from(overlap)]);
          }
          return covered;
        }""")
    finally:page.close()
    rows=[]
    for i,values in bits:
        mask=np.array(values,dtype='uint8').reshape((320,240))
        thickness=cv2.distanceTransform(mask,cv2.DIST_L2,5)*.5
        rows.append({'frontPathZeroBased':i,'overlapSamples':int(mask.sum()),'maxInscribedAtHalfUnitGrid':float(thickness.max())})
    return rows

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('output',type=Path);dest=p.parse_args().output
    spec=read(ROOT/'freeze.json')['eligibility']['screenedFirst'];source=ROOT/'eligibility'/spec['source']
    assert sha(source.read_bytes())==spec['sha256']
    with sync_playwright() as api,browser_for(api) as browser:rows=overlap(browser,source)
    write_report(dest,{'inspectedPathZeroBased':13,'view':[215,248,120,160],'sampleStep':.5,'measured':rows,
                       'eligible':False,'missingSolverWasRun':False})
    assert rows and max(r['maxInscribedAtHalfUnitGrid'] for r in rows)<=.5
