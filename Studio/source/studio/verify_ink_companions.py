"""Replay the two known detached-ink failures with a frozen camera and the same ±6° drive."""
import argparse
import io
import json
import subprocess
import tempfile
import zipfile
from pathlib import Path

import cv2
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import HERE, browser_for, open_page, pack
from verify_cohort_motion import KEYS
from verify_head import sheet
from verify_structure import command, write


SOURCES=HERE/'examples/holdout/material-axis-2'
# Local review of independently isolated authored paints on the original 640-pixel reference.
CASES={
    'doodleguy':{'ink':['path2996'],'points':[[47,20],[39,36],[32,52],[29,68],[29,84],[31,100],[34,108]],
                 'protect':[[75,72,123,105],[18,185,171,583]],'stationaryInk':[[67,64],[68,68],[67,70],[65,74],[64,76]],
                 'polygon':[[23,6],[59,6],[62,11],[65,18],[66,33],[64,47],[63,57],[62,64],[61,69],[60,73],
                            [59,76],[57,81],[56,88],[54,94],[51,101],[47,111],[45,119],[40,121],[22,118]],
                 'extra':[]},
    'spevi':{'ink':['path3555','path3789'],'points':[[172,121],[165,142],[165,156],[170,191],[163,212],[158,198],[161,219]],
             'protect':[[130,129,148,150],[119,172,144,207]],'stationaryInk':[],
             'polygon':[[149,93],[178,93],[179,230],[167,235],[150,230],[150,198],[152,184],[149,154]],
             'extra':['path4719','path4717','path4741','path4745']}
}


def setup(file, model, reference):
    write(file,model)
    w,h=reference['rasterSize'];vx,vy,vw,vh=model['view'];x,y=reference['motion']['root']
    owner=reference['motion']['referencePaintId']
    command(file,[{'op':'param.set','id':'sway','value':{'min':-6,'max':6},'initial':0},
                  {'op':'skeleton.set','value':{'id':'lock','x':vx+x*vw/w,'y':vy+y*vh/h,'angle':90,'length':36,
                                                 'drivers':{'angle':[{'parameter':'sway','gain':1}]}}},
                  {'op':'skin.set','value':{'id':'paint','target':owner,'weights':{'lock':1}}},
                  {'op':'motion-settings','duration':2,'loop':True},{'op':'track','name':'sway','keys':KEYS}])


def evidence(file,owner,out,polygon=None):
    args=['--polygon',json.dumps(polygon),'--use-drawn-region'] if polygon is not None else []
    subprocess.run(['node',str(HERE/'cli.mjs'),'ink-companions',str(file),str(out),'--owner',owner,*args],check=True)
    return json.loads(out.read_bytes())


def rgb(page):
    return np.asarray(Image.open(io.BytesIO(page.screenshot())).convert('RGB'))


def actual_ink(page,ids,full):
    # Removing the authoritative paint also removes every generated instance of that path.
    saved=page.evaluate("""ids=>ids.map(id=>{const n=document.querySelector('#drawing').querySelector('svg').getElementById(id);
      const old=n.style.cssText;n.style.setProperty('visibility','hidden','important');return old;})""",ids)
    try:other=rgb(page)
    finally:page.evaluate("([ids,old])=>ids.forEach((id,i)=>document.querySelector('#drawing svg').getElementById(id).style.cssText=old[i])",[ids,saved])
    return np.abs(full.astype('int16')-other.astype('int16')).max(axis=2)>12


def score(ink,coords):
    distance=cv2.distanceTransform((~ink).astype('uint8'),cv2.DIST_L2,cv2.DIST_MASK_PRECISE)
    values=[float(cv2.getRectSubPix(distance,(1,1),tuple(map(float,p)))[0,0]) for p in coords]
    return {'distancePixels':values,'mean':float(np.mean(values)),'over2px':sum(v>2 for v in values)}


def cutouts(image,box):
    x,y,r,b=box
    return Image.fromarray(image[max(0,y-4):b+8,max(0,x-12):r+14])


def replay(browser,files,ref,case,out):
    w,h=ref['rasterSize'];factor=1024/max(w,h);size=np.rint(np.array([w,h])*factor).astype(int);ratio=size/[w,h]
    pages={}
    for key,path in files.items():
        entry=path.with_suffix('.html');pack(path,entry);pages[key]=open_page(browser,entry,tuple(map(int,size)))
    root=np.array(ref['motion']['root'])*ratio;points=(np.array(case['points'])+.5)*ratio-.5
    fixed=(np.array(case['stationaryInk'])+.5)*ratio-.5 if case['stationaryInk'] else None
    roi=np.rint(ref['motion']['roi']*np.tile(ratio,2)).astype(int)
    negative=np.rint(np.array(case['protect'])*np.tile(ratio,2)).astype(int)
    rows=[];peaks=[];animation=[];rest={}
    for frame in range(49):
        row={'frame':frame};parts=[]
        for key,page in pages.items():
            angle=page.evaluate("t=>studio.seek(t).pose.sway",frame/24);img=rgb(page)
            rad=np.radians(angle);c,s=np.cos(rad),np.sin(rad)
            expected=(points-root)@np.array([[c,s],[-s,c]])+root
            ink=actual_ink(page,case['ink'],img)
            if frame==0:rest[key]=img
            delta=np.abs(img.astype('int16')-rest[key].astype('int16')).max(axis=2)
            row[key]={**score(ink,expected),'degrees':angle,'protectedRGBGT8':[int((delta[y:b,x:r]>8).sum()) for x,y,r,b in negative],
                      'stationaryInk':score(ink,fixed) if fixed is not None else None}
            if frame in [12,36]:peaks.append((key+' '+str(round(angle))+' deg',cutouts(img,roi)))
            if key in ['A','E']:parts.append(cutouts(img,roi))
            if frame==48:assert np.array_equal(img,rest[key])
        if parts:
            composite=Image.new('RGB',(sum(im.width for im in parts)+2,parts[0].height),'white')
            composite.paste(parts[0]);composite.paste(parts[1],(parts[0].width+2,0));animation.append(composite)
        rows.append(row)
    assert all(np.array_equal(rest['A'],im) for im in rest.values())
    sheet(out/'extremes.png',peaks,174)
    animation[0].save(out/'comparison.gif',save_all=True,append_images=animation[1:],duration=[42,42,41]*16+[42],loop=0,disposal=2)
    for page in pages.values():page.close()
    return {'viewport':size.tolist(),'roi':roi.tolist(),'frames':rows,'referencePointsAt640':case['points'],
            'protectedAt640':case['protect'],'stationaryInkPointsAt640':case['stationaryInk'],'neutralAndLoopRGBMax':0,
            'scores':{k:{'meanDistance':float(np.mean([r[k]['mean'] for r in rows])),
                         'over2px':sum(r[k]['over2px'] for r in rows),
                         'protectedMax':max(max(r[k]['protectedRGBGT8']) for r in rows),
                         'stationaryOver2px':sum(r[k]['stationaryInk']['over2px'] for r in rows) if fixed is not None else None} for k in pages}}


def study(out):
    out.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as folder,sync_playwright() as api,browser_for(api) as browser,zipfile.ZipFile(out/'editable.zip','w',zipfile.ZIP_DEFLATED) as archive:
        work=Path(folder);summary={}
        for name,case in CASES.items():
            d=out/name;d.mkdir(exist_ok=True);src=SOURCES/name;ref=json.loads((src/'reference.json').read_bytes());m=import_project(src/'source.svg')
            root=work/name;root.mkdir();a=root/'A.json';setup(a,m,ref)
            evidence_path=d/'native-evidence.json';e=evidence(a,ref['motion']['referencePaintId'],evidence_path)
            whole=[r['target'] for r in e['candidates'] if r['decision']=='whole-candidate']
            files={'A':a}
            for k,ids,mode in [('C',whole,'whole'),('D',case['ink'],'local')]:
                file=root/(k+'.json');file.write_bytes(a.read_bytes())
                if ids:command(file,[{'op':'structure.bindInk','evidence':e,'selections':[{'target':t,'mode':mode} for t in ids],
                                      'note':'已见角色逐绘片局部复核' if k=='D' else '固定自动整件候选对照'}])
                files[k]=file
            vp=np.asarray(m['view']);polygon=(np.array(case['polygon'])*vp[2:]/ref['rasterSize']+vp[:2]).tolist()
            drawn=evidence(a,ref['motion']['referencePaintId'],d/'review-region.json',polygon)
            choices={v['target']:v['decision'] for v in drawn['candidates']};file=root/'E.json';file.write_bytes(a.read_bytes())
            picked=[{'target':t,'mode':'whole' if choices[t]=='surface-review' else 'local'} for t in case['ink']+case['extra']]
            command(file,[{'op':'structure.bindInk','evidence':drawn,'selections':picked,'note':'人工圈内保留作者原笔触，按源件核对重合填色、发线与邻近耳线或衣袖。'}])
            files['E']=file
            result=replay(browser,files,ref,case,d);result.update(autoWhole=whole,reviewedLocal=case['ink'],humanSeconds=None,
                drawnReview=picked,basis='已见案例，人工从原画和单独绘片标出属于该发束的可见线心，变换后同源逐帧消融测距；未设隐藏真值')
            write(d/'frames.json',result);archive.write(files['E'],name+'.svgrig.json')
            summary[name]=result['scores'];print(name,summary[name],flush=True)
    write(out/'summary.json',summary)


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('output',type=Path)
    study(p.parse_args().output.resolve())
