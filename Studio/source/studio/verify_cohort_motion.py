"""Render the registered single-piece B pose alongside the two independently selected bindings."""
import collections
import tempfile
from pathlib import Path
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
from observe import browser_for,open_page,pack,screenshot
from verify_structure import command,write
from verify_head import picture,sheet

KEYS=[[0,0],[.5,6],[1,0],[1.5,-6],[2,0]]


def pick_candidate(structure,codes,table,motion,include_confirmed=False):
    x,y,r,b=motion['roi'];pixels=collections.Counter(table.get(int(n)) for n in codes[y:b,x:r].ravel())
    eligible={'candidate','confirmed'} if include_confirmed else {'candidate'}
    choices=[p for p in structure['parts'] if p['status'] in eligible and p['kind']==motion['kind'] and pixels[p['id']]>0]
    return min(choices,key=lambda p:(-pixels[p['id']],p['id']))['id'] if choices else None


def setup(work,model,structure,ref,codes,ids,condition,fixed_id=None,use_saved=False):
    motion=ref['motion'];manual=condition=='B'
    target=motion['referencePaintId'] if manual else fixed_id or pick_candidate(structure,codes,ids,motion,include_confirmed=use_saved)
    w,h=ref['rasterSize'];vx,vy,vw,vh=model['view']
    xy=lambda p:[vx+p[0]*vw/w,vy+p[1]*vh/h]
    commands=[{'op':'param.set','id':'registered-sway','value':{'min':-6,'max':6},'initial':0}]
    if not use_saved:commands.append({'op':'structure.import','value':structure})
    file=work/(condition+'.json');write(file,model)
    if manual:
        commands.append({'op':'structure.confirm','id':target,'value':{'kind':motion['kind'],'axis':{'root':xy(motion['root']),'tip':xy(motion['tip']),'basis':'frozen-visible-paint-review'}},'note':'事前原画单绘制件和旋转轴'})
    command(file,commands)
    if target:command(file,[{'op':'structure.bind','id':target,'parameter':'registered-sway'}])
    command(file,[{'op':'motion-settings','duration':2,'loop':True},{'op':'track','name':'registered-sway','keys':KEYS}])
    entry=work/(condition+'.html');pack(file,entry);return target,file,entry


def compare_motion(model,methods,ref,codes,ids,out,*,fixed_source=None,saved_models=None):
    with tempfile.TemporaryDirectory() as folder,sync_playwright() as api,browser_for(api) as browser:
        work=Path(folder);entries={};saved_models=saved_models or {}
        for k,structure in methods.items():
            document=saved_models.get(k,model)
            if k in saved_models and document['structure']!=structure:raise ValueError('回放工程与计分结构不符 '+k)
            entries[k]=setup(work,document,structure,ref,codes,ids,k,fixed_source,use_saved=k in saved_models)
        w,h=ref['rasterSize'];scale=1024/max(w,h);size=(round(w*scale),round(h*scale))
        roi=[round(q*scale) for q in ref['motion']['roi']];x,y,r,b=roi
        pages={k:open_page(browser,item[2],size) for k,item in entries.items()};frames=[];thumbs=[];rest={}
        for step in range(49):
            t=step/24;pics={}
            for k,page in pages.items():
                pose=page.evaluate('t=>studio.seek(t).pose',t);pics[k]=np.asarray(picture(screenshot(page)).convert('RGB'))
                if t in [.5,1.5]:assert abs(pose['registered-sway'])==6
                if t==0:rest[k]=pics[k]
                if step==48:assert np.array_equal(rest[k],pics[k])
            ref_image=pics['B'];row={'frame':step}
            for k in entries:
                delta=np.abs(pics[k].astype('int16')-ref_image.astype('int16')).max(axis=2)
                changed=np.abs(pics[k].astype('int16')-rest[k].astype('int16')).max(axis=2)
                row[k]={'roiPixelsGT8':int((delta[y:b,x:r]>8).sum()),'animatedPixelsGT8':int((changed>8).sum())}
                if t in [.5,1.5]:thumbs.append((k+' '+str(round(pose['registered-sway']))+'°',Image.fromarray(pics[k][y:b,x:r])))
            frames.append(row)
        sheet(out/'motion.png',thumbs,145)
        for page in pages.values():page.close()
        return {'referenceBasis':'人工确认单个可见 SVG 绘图及转轴，无隐藏面真值','viewport':size,'roiPixels':roi,'fps':24,'frames':frames,
            'bindings':{k:{'selected':v[0],'bindingApplied':v[0] is not None,'sameAsManual':v[0]==entries['B'][0]} for k,v in entries.items()},
            'loopMaxRGB':0,'browser':browser.version}
