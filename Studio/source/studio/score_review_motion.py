"""Independently render a submitted local-motion project against the frozen five-author reference."""
import argparse
import json
from pathlib import Path
import tempfile
import zipfile

import numpy as np
from playwright.sync_api import sync_playwright
from observe import browser_for,pack
from review_study import COHORT,identity,planned_job,read,sha,write
from test_export_media import screenshot_surface,truth_page


def visible_difference(a,b):
    def premultiplied(frame):
        img=frame.copy();img[:,:,:3]=(img[:,:,:3]*img[:,:,3:]+127)//255
        return img
    return np.abs(premultiplied(a)-premultiplied(b)).max(axis=2)

def measure_playback(m,pages,size,region):
    x,y,r,b=region
    rows=[];max_time_error=0.;base=None;ref_base=None;changed_both=[];loop=False
    for i in range(49):
        t=i/24
        a,bg=[screenshot_surface(p,t) for p in pages]
        poses=[p.evaluate("t=>renderTruth(t).pose['registered-sway']??null",t) for p in pages]
        if poses[0] is None:max_time_error=None
        elif max_time_error is not None:max_time_error=max(max_time_error,abs(poses[0]-poses[1]))
        diff=visible_difference(a,bg);roi=diff[y:b,x:r]
        if i==0:base=a.copy();ref_base=bg.copy()
        moved=visible_difference(a,base)[y:b,x:r]>8;wanted=visible_difference(bg,ref_base)[y:b,x:r]>8
        if i in (12,36):changed_both.append(int(np.count_nonzero(moved&wanted)))
        if i==48:loop=not np.any(visible_difference(a,base))
        rows.append({'frame':i,'roiPixels':int(roi.size),'roiPixelsGt8':int((roi>8).sum()),
                     'outsideRoiPixelsGt8':int((diff>8).sum()-(roi>8).sum()),'maxChannelError':int(diff.max())})
    fraction=max(z['roiPixelsGt8']/z['roiPixels'] for z in rows)
    full=max((z['roiPixelsGt8']+z['outsideRoiPixelsGt8'])/(size[0]*size[1]) for z in rows)
    neutral_ok=rows[0]['maxChannelError']==0
    motion_ok=max_time_error is not None and max_time_error<1e-8 and m['animation']['duration']==2 and m['animation'].get('loop') is True
    # Full-picture counts are reported alongside the registered region. Invisible structures have no truth in this study.
    return {'viewport':size,'roiPixels':[x,y,r,b],'frames':rows,'loopExact':loop,
            'maxRoiErrorFraction':fraction,'maxWholeFrameErrorFraction':full,'neutralExact':neutral_ok,'actualAndExpectedMotionOverlapAtExtremes':changed_both,'registeredMotion':motion_ok,
            'localVisibleMotionPassed':bool(max(fraction,full)<=.01 and neutral_ok and min(changed_both)>0 and loop and motion_ok)}


def quality(kit,trial,project):
    row=planned_job(kit,trial);m=read(project)
    if m['source']['sha256']!=row['registeredSource']:raise ValueError('成品没有使用作业的登记原稿')
    first=COHORT/'first-pass';source=first/'editable-projects.zip'
    if sha(source)!=read(first/'media.json')['projectArchiveSha256']:raise ValueError('对照工程包摘要改变')
    original=read(first/row['caseId']/'result.json')['motion'];size=original['viewport'];region=original['roiPixels']
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
        work=Path(tmp);ref=work/'reference.json'
        with zipfile.ZipFile(source) as z:ref.write_bytes(z.read(row['caseId']+'/B.svgrig.json'))
        pages=[]
        for name,doc in [('submitted',project),('reference',ref)]:
            page=work/(name+'.html');pack(doc,page);pages.append(truth_page(browser,page,size))
        result=measure_playback(m,pages,size,region)
        for p in pages:p.close()
    return {'trialId':trial,'projectSha256':sha(project),'modelIdentity':identity(project),'source':row['registeredSource'],
            'referencePackageSha256':sha(source),**result}


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('kit',type=Path);p.add_argument('trial');p.add_argument('project',type=Path);p.add_argument('output',type=Path)
    a=p.parse_args();result=quality(a.kit,a.trial,a.project)
    if a.output.exists():raise FileExistsError('请为这次成品评分选择新文件')
    write(a.output,result);print(json.dumps({k:v for k,v in result.items() if k!='frames'},ensure_ascii=False))
