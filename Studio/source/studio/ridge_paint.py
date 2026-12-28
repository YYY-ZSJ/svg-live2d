"""Lift one front in a temporary native rendering and measure retained paint or transparency along a stored proposal."""
import argparse
import io
import json
from pathlib import Path
import subprocess
import sys

import numpy as np
from PIL import Image

from observe import HERE
from vision_capture import BIT_MIDPOINT,MIN_BIT_MARGIN,pixels,source_page
from vision_native_orders import PROBE
from ridge_native_route import observed_route

sys.path.insert(0,str(HERE/'vision'))
from hair_links import sample_cubic

OPAQUE = 212
TRANSPARENT = 24
TRIM_ALPHA = 128
PAINT_TOLERANCE = 28
MIN_COMPOSITED_CHANGE = 16


def composed(page):
    rgba=np.asarray(Image.open(io.BytesIO(page.screenshot(omit_background=True))).convert('RGBA'),dtype=np.uint16)
    rgba[:,:,:3]=(rgba[:,:,:3]*rgba[:,:,3:]+127)//255
    return rgba.astype(np.int16)


def opened_surface(project,view,side,front,target,paint,pixel_size,*,require_dominant=False):
    with source_page(project,view,side,offline=True,white_background=False) as (page,w,h):
        if [w,h]!=pixel_size:raise ValueError('无法重现原来的像素取景')
        # The temporary original stays intact while measuring colour, alpha and the result of toggling one selected object.
        page.evaluate("""()=>{let reset=[];window.showWithout=ids=>{
          for(const [el,style] of reset)el.style.cssText=style;reset=[];
          for(const id of ids){const el=document.getElementById(id);if(!el)throw Error('找不到原稿对象');
            reset.push([el,el.style.cssText]);el.style.setProperty('display','none','important');}
        }}""")
        initial=composed(page);page.evaluate('ids=>showWithout(ids)',[front]);opened=composed(page)
        if target:
            page.evaluate('ids=>showWithout(ids)',[front,target]);without=composed(page)
        page.evaluate('()=>showWithout([])')
        items={r['id']:r for r in page.evaluate(PROBE)}
        selected=[front,target] if target else [front]
        if any(i not in items or items[i]['reason'] for i in selected):
            return None,'所选前件或绘片具有共享实例、滤镜、混合、标记或无法隔离'
        opened_rgb=opened[:,:,:3]+255-opened[:,:,3:]
        pigment=True if paint is None else np.max(np.abs(opened_rgb-paint),axis=2)<=PAINT_TOLERANCE
        if require_dominant or any(i['reason'] for i in items.values()):
            # Miscellaneous filters elsewhere in a character can make a global false-colour pass invalid.
            # Keep the author composition and accept only pixels that actually change when hiding each selected object.
            coverage=np.max(np.abs(initial-opened),axis=2)>=MIN_COMPOSITED_CHANGE
            if target:
                effect=np.max(np.abs(opened-without),axis=2)>=MIN_COMPOSITED_CHANGE
                surface=pigment&effect&(opened[:,:,3]>=OPAQUE)
                if require_dominant:
                    # Leave every other author's paint unchanged. The difference between white and black
                    # through the selected object's original alpha measures its effective contribution.
                    page.evaluate('id=>nativePaint.hide(id)',front)
                    page.evaluate('id=>nativePaint.tint(id,0)',target);dark=pixels(page).astype(np.int16)
                    page.evaluate('id=>nativePaint.tint(id,7)',target);light=pixels(page).astype(np.int16)
                    dominant=np.min(light-dark,axis=2)>=BIT_MIDPOINT+MIN_BIT_MARGIN
                    return (surface&dominant,coverage,'single-source-colour-response'),None
            else:surface=opened[:,:,3]<=TRANSPARENT
            return (surface,coverage,'original-composition-differences'),None
        group=[target] if target else [id_ for id_ in items if id_!=front]
        page.evaluate('ids=>nativePaint.contributors(ids)',[[front],group]);before=pixels(page)
        page.evaluate('id=>nativePaint.hide(id)',front);after=pixels(page)[:,:,1]
        surface=pigment&(after>=OPAQUE) if target else (after<=TRANSPARENT)
        return (surface,before[:,:,0]>=TRIM_ALPHA,'native-alpha-contributions'),None


def inspect(project,key):
    doc=json.loads(project.read_bytes());row=next((r for r in doc.get('structure',{}).get('ridgeReviews',[]) if r['id']==key),None)
    if not row:raise ValueError('请先保存要核对的像素判断')
    v=row['observation'];fp=json.loads(subprocess.check_output(['node',str(HERE/'cli.mjs'),'fingerprint',str(project)]))['sha256']
    if fp!=v['sourceFingerprint']:raise ValueError('原稿已变化，请重新检查像素候选')
    front=v['visibleFrontId'];sources=[p['visibleOwner'] for p in v['pieces']]
    report={'basis':'native-front-removal','sourceRevision':doc['revision'],'sourceFingerprint':fp,
            'reviewId':key,'front':front,'target':None,'status':'unresolved','pixelSize':v['pixelSize']}
    if not front or sources[0]!=sources[1] or sources[0]==front or any(p['visibleOwnerShare']<.65 for p in v['pieces']):
        return {**report,'reason':'两端未指向同一可见绘片或稳定的透明背景；可独立核对两个原生笔触'}
    target=sources[0];view=v['view'];w,h=v['pixelSize']
    color=np.median([p['paint'] for p in v['pieces']],axis=0)
    result,reason=opened_surface(project,view,max(w,h),front,target,color,[w,h])
    if reason:return {**report,'reason':reason}
    surface,coverage,mode=result
    scale=np.array([w,h])/view[2:]
    control=(np.array(v['cubic'])-view[:2])*scale-.5
    arc_bound=np.linalg.norm(np.diff(control,axis=0),axis=1).sum()
    steps=max(2,int(np.ceil(arc_bound*2)))
    xy=np.rint(sample_cubic(control,np.linspace(0,1,steps))).astype(int);x,y=xy.T
    if np.any(x<0) or np.any(x>=w) or np.any(y<0) or np.any(y>=h):
        return {**report,'reason':'候选曲线超出核对画幅'}
    inside=coverage[y,x];count=int(inside.sum())
    share=float(surface[y[inside],x[inside]].mean()) if count else 0.
    route,limited=observed_route(surface,coverage,control[[0,3]],np.array(view[:2]),scale) if count else (None,False)
    status=('existing-paint' if target is not None else 'transparent-opening') if route else 'unresolved'
    return {**report,'measurement':mode,'status':status,'target':target,'bothEndsConnectedAfterLift':bool(route),'connectedAreaInsideFrontPx':route['connectedPaintPixels'] if route else 0,
            'testedCubicSamplesInsideFront':count,'fractionWithExpectedSource':round(share,5),'inferredCubicPass':bool(count and share>=.8),
            'nativePixelRoute':route,'routeSearchLimitReached':limited,
            'reason':{'existing-paint':'移开前件后，原稿同一绘片连续穿过此处','transparent-opening':'移开前件后，两端之间有连续的原稿透明区域',
                      'unresolved':'可见端点、原稿颜料或隐藏曲线缺少一致的连续支持'}[status]}


if __name__=='__main__':
    cmd=argparse.ArgumentParser(description=__doc__);cmd.add_argument('project',type=Path);cmd.add_argument('output',type=Path)
    cmd.add_argument('--review',required=True);args=cmd.parse_args();record=inspect(args.project.resolve(),args.review)
    with args.output.open('x',encoding='utf8',newline='\n') as f:json.dump(record,f,ensure_ascii=False,indent=2);f.write('\n')
