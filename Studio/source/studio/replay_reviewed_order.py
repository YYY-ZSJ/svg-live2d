"""Replay the baseline, independent native order and current player at exactly the same pixels and times."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import shutil
import tarfile
import tempfile

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright

from observe import HERE,browser_for,pack
from review_study import write
from test_export_media import run_export,truth_page
from test_reviewed_order import RULE,SIZE,controls,capture,premul
from verify_structure import command

BASELINE='e654457'


def baseline_player(tmp,project,revision=BASELINE):
    archive=tmp/'base.tar'
    subprocess.run(['git','archive','-o',str(archive),revision,'studio/*.mjs','studio/shell.html','studio/studio.css'],cwd=HERE.parent,check=True)
    with tarfile.open(archive) as files:files.extractall(tmp,filter='data')
    page=tmp/'baseline.html'
    subprocess.run(['node',str(tmp/'studio/cli.mjs'),'pack',str(project),str(page),'player'],stdout=subprocess.DEVNULL,check=True)
    return page


def render(out):
    model=out/'editable.svgrig.json'
    with tempfile.TemporaryDirectory() as folder,sync_playwright() as api,browser_for(api) as browser:
        tmp=Path(folder);old=baseline_player(tmp,model)
        new=tmp/'current.html';pack(model,new)
        vector=tmp/'vector.json';shutil.copyfile(model,vector);command(vector,[{'op':'crossing.coverage','id':RULE,'value':None}])
        vector_html=tmp/'vector.html';pack(vector,vector_html)
        views=[truth_page(browser,f,SIZE) for f in (old,new,vector_html)]
        normal,swapped,alpha,_=controls(browser,model,tmp);active=np.rint(normal*(1-alpha)+swapped*alpha)
        movie=out/'comparison.mp4';encoder=subprocess.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{SIZE[0]*3}x{SIZE[1]}',
            '-framerate','24','-i','-','-c:v','libx264','-crf','17','-pix_fmt','yuv420p','-movflags','+faststart',str(movie)],stdin=subprocess.PIPE)
        metrics=[];extreme=None
        try:
            for i in range(49):
                t=i/24
                reports=[p.evaluate('t=>renderTruth(t)',t) for p in views]
                assert all(r['pose']==reports[0]['pose'] for r in reports)
                images=[premul(capture(p)) for p in views];target=active if reports[0]['crossings'] else normal
                delta=[np.max(abs(x-target),axis=2) for x in images]
                metrics.append([[int(np.ceil(d.max())),int((d>8).sum()),int((d[alpha[:,:,0]==0]>8).sum())] for d in delta])
                if i==12:extreme=[*images[:2],target]
                if i<48:
                    frame=np.concatenate([images[0],target,images[1]],axis=1)
                    encoder.stdin.write(np.ascontiguousarray(np.rint(frame[:,:,:3]).astype('uint8')).tobytes())
        finally:
            encoder.stdin.close();returncode=encoder.wait()
        assert not returncode
        # Top row shows the collar; the second shows an unrelated eye where the old compositor changed edges.
        sheet=Image.new('RGB',(3*180*2,2*100*2))
        for j,rect in enumerate(((110,238,290,338),(116,145,296,245))):
            for k,image in enumerate((extreme[0],extreme[2],extreme[1])):
                crop=Image.fromarray(np.rint(image[:,:,:3]).astype('uint8')).crop(rect).resize((360,200),Image.Resampling.NEAREST)
                sheet.paste(crop,(360*k,200*j))
        sheet.save(out/'details.png')
        frame=tmp/'pose.svg';run_export(model,frame,'--width',str(SIZE[0]),'--height',str(SIZE[1]),'--time','.5')
        page=browser.new_page(viewport=dict(zip(('width','height'),SIZE)));page.goto(frame.as_uri())
        diff=abs(premul(capture(page))-active).max(2);page.close()
        summary={'baseline':BASELINE,'dimensions':SIZE,'source':json.loads(model.read_bytes())['source']['sha256'],
                 'projectSha256':hashlib.sha256(model.read_bytes()).hexdigest(),'columns':['baseline','native-reference','current'],
                 'duration':2,'fps':24,'loopCheckedAtFrame':48,'counts':['peakPremultiplied','pixelsOver8','pixelsOver8OutsideCurve'],
                 'worstBaseline':np.max(np.asarray(metrics)[:,0],axis=0).tolist(),'worstCurrent':np.max(np.asarray(metrics)[:,1],axis=0).tolist(),
                 'worstVector':np.max(np.asarray(metrics)[:,2],axis=0).tolist(),'standaloneSvg':[int(np.ceil(diff.max())),int((diff>8).sum())]}
        write(out/'comparison.json',summary);print(summary)
        assert summary['worstBaseline'][2]>7000 and summary['worstCurrent'][0]<=4 and summary['worstCurrent'][1]==0
        assert summary['standaloneSvg'][0]<=4 and summary['standaloneSvg'][1]==0


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('folder',type=Path);render(p.parse_args().folder.resolve())
