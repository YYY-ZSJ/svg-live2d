"""逐帧核对已旋转的三层袖口，不让编辑器预览尺寸影响交付。"""
import argparse
import base64
import hashlib
import json
import subprocess
import tempfile
from pathlib import Path

import cv2
import numpy as np
from observe import HERE, browser_for, sync_playwright
from scene_render import FRAME
from test_export_media import pixels

WINDOWS = [(1780,1100),(1175,860),(854,600),(412,850)]
SETUP = """import {elbowLesson} from './example-elbow.mjs';
import {exportScene} from './scene-export.mjs';
import {newFilm} from './scene-model.mjs';
import {indexTree} from './document-read.mjs';
const model=elbowLesson();
if(process.argv[3]==='no-glint')indexTree(model.source.svg).get('ring')[1].display='none';
const film=newFilm(model,{width:768,height:432,fps:24});
const shot=film.shots[0],actor=shot.actors[0];
actor.keys[0][1].angle=13.5;
if(process.argv[2]==='motion'){
  actor.mirror=true;
  const center=shot.camera[0][1];
  shot.camera.push([36,{...center,x:360.4,y:206.2,angle:74,scale:.74},'smooth'],[71,{...center,angle:-16}]);
}
exportScene(film,process.argv[1]);"""


def interior(alpha):
    # Keep fully transparent holes too, even if no covered pixel survived a crack.
    contours,_=cv2.findContours((alpha>32).astype(np.uint8),cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE)
    mask=cv2.drawContours(np.zeros_like(alpha,dtype=np.uint8),contours,-1,1,cv2.FILLED)
    return cv2.erode(mask,np.ones((9,9),np.uint8))>0


def image(page, frame, samples):
    data=base64.b64decode(page.evaluate(FRAME,[frame,True,False,samples]),validate=True)
    return pixels(data).astype(np.uint8)


def inspect(page, frames, samples, control=None):
    report=[]
    for frame in frames:
        rgba=image(page,frame,samples)
        assert rgba.shape==(432,768,4)
        channel=rgba[:,:,3]
        mask=interior(channel)
        alpha=channel[mask]
        report.append({'frame':frame,'sha256':hashlib.sha256(rgba.tobytes()).hexdigest(),
                       'interior':len(alpha),'alphaMin':int(alpha.min()),
                       'below247':int((alpha<247).sum()),'notOpaque':int((alpha<255).sum())})
        if control and alpha.min()<255:
            # The animated gold rim extends beyond the opaque hand. Check every
            # exception against the same actor without this translucent path.
            other=image(control,frame,samples)[:,:,3]
            report[-1]['withoutGlintMin']=int(other[interior(other)].min())
            report[-1]['unexplained']=int((mask&(channel<255)&(channel==other)).sum())
    return report


def check(browser,path,control_path,full,samples):
    rows=[]
    control=browser.new_page()
    control.context.set_offline(True)
    control.goto(control_path.as_uri())
    control.wait_for_function('!!window.sceneDesk')
    for w,h in WINDOWS:
        page=browser.new_page(viewport={'width':w,'height':h},device_scale_factor=2 if w==412 else 1)
        page.context.set_offline(True)
        page.goto(path.as_uri())
        page.wait_for_function('!!window.sceneDesk')
        before=page.evaluate('sceneDesk.observe()')
        report=inspect(page,range(72) if full else [0,13,27,32,37,62],samples,control)
        assert before==page.evaluate('sceneDesk.observe()')
        assert not page.locator('body > div[inert]').count()
        rows.append({'window':[w,h],'scale':page.locator('#stage').evaluate('e=>e.style.transform'),
                     'frames':report})
        print(w,len(report),sum(r['interior'] for r in report),min(r['alphaMin'] for r in report),
              sum(r['notOpaque'] for r in report),'same',rows[0]['frames']==report,flush=True)
        page.close()
    control.close()
    return rows


def run(output,full=False,samples=1):
    result={'samples':samples,'output':[768,432],'fps':24}
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
        for mode in ('rotation','motion'):
            file=Path(tmp)/(mode+'.html')
            control=Path(tmp)/(mode+'-control.html')
            for target,variant in [(file,'original'),(control,'no-glint')]:
                subprocess.run(['node','--input-type=module','-e',SETUP,str(target),mode,variant],cwd=HERE,check=True)
            result[mode]=check(browser,file,control,full,samples)
    output.write_text(json.dumps(result,separators=(',',':'))+'\n',encoding='utf8',newline='\n')
    for mode in ('rotation','motion'):
        first=result[mode][0]['frames']
        assert all(line['frames']==first for line in result[mode]),mode
        assert all(r['interior']>15000 for r in first),mode
        for r in first:
            if r['notOpaque']:
                assert r['withoutGlintMin']==255 and r['unexplained']==0,(mode,r)
        assert len({r['sha256'] for r in first})>=5,mode


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output',type=Path)
    parser.add_argument('--full',action='store_true')
    parser.add_argument('--supersample',type=int,choices=(1,2,4),default=1)
    args=parser.parse_args()
    run(args.output,args.full,args.supersample)
