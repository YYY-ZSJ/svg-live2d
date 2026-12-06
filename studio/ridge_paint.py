"""Lift one front in a temporary native rendering and measure retained paint or transparency along a stored proposal."""
import argparse
import json
from pathlib import Path
import subprocess
import sys

import numpy as np

from observe import HERE
from vision_capture import pixels,source_page
from vision_native_orders import PROBE
from ridge_native_route import observed_route

sys.path.insert(0,str(HERE/'vision'))
from hair_links import sample_cubic

OPAQUE = 212
TRANSPARENT = 24
TRIM_ALPHA = 128
PAINT_TOLERANCE = 28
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
    target=sources[0];view=v['view'];side=max(v['pixelSize'])
    with source_page(project,view,side,offline=True) as (page,w,h):
        if [w,h]!=v['pixelSize']:raise ValueError('无法重现原来的像素取景')
        # Capture the actual colours before instrumenting source alpha. This page is a private temporary copy.
        page.evaluate("""id=>{const e=document.getElementById(id);if(!e)throw Error('找不到前件');
          const css=e.style.cssText;e.style.setProperty('display','none','important');window.restoreFront=()=>e.style.cssText=css;}""",front)
        opened_rgb=pixels(page);page.evaluate('restoreFront()')
        sources_meta={r['id']:r for r in page.evaluate(PROBE)}
        if any(s['reason'] for s in sources_meta.values()):
            return {**report,'reason':'含共享实例、滤镜、混合或标记，当前测量无法隔离绘制贡献'}
        if front not in sources_meta or target is not None and target not in sources_meta:
            return {**report,'reason':'可见来源不是可隔离的绘制对象'}
        # For a no-owner trace, measure the union of all retained sources to distinguish a hole from white paint.
        group=[target] if target is not None else [id_ for id_ in sources_meta if id_!=front]
        page.evaluate('ids=>nativePaint.contributors(ids)',[[front],group])
        before=pixels(page)
        page.evaluate('id=>nativePaint.hide(id)',front);after=pixels(page)[:,:,1]
    scale=np.array([w,h])/view[2:]
    control=(np.array(v['cubic'])-view[:2])*scale-.5
    paint=np.array([p['paint'] for p in v['pieces']]);color=np.median(paint,axis=0)
    pigment=np.max(np.abs(opened_rgb.astype(float)-color),axis=2)<=PAINT_TOLERANCE
    surface=pigment&(after>=OPAQUE) if target is not None else (after<=TRANSPARENT)
    coverage=before[:,:,0]>=TRIM_ALPHA
    arc_bound=np.linalg.norm(np.diff(control,axis=0),axis=1).sum()
    steps=max(2,int(np.ceil(arc_bound*2)))
    xy=np.rint(sample_cubic(control,np.linspace(0,1,steps))).astype(int);x,y=xy.T
    if np.any(x<0) or np.any(x>=w) or np.any(y<0) or np.any(y>=h):
        return {**report,'reason':'候选曲线超出核对画幅'}
    inside=coverage[y,x];count=int(inside.sum())
    share=float(surface[y[inside],x[inside]].mean()) if count else 0.
    route,limited=observed_route(surface,coverage,control,np.array(view[:2]),scale) if count else (None,False)
    status=('existing-paint' if target is not None else 'transparent-opening') if route else 'unresolved'
    return {**report,'status':status,'target':target,'bothEndsConnectedAfterLift':bool(route),'connectedAreaInsideFrontPx':route['connectedPaintPixels'] if route else 0,
            'testedCubicSamplesInsideFront':count,'fractionWithExpectedSource':round(share,5),'inferredCubicPass':bool(count and share>=.8),
            'nativePixelRoute':route,'routeSearchLimitReached':limited,
            'reason':{'existing-paint':'移开前件后，原稿同一绘片连续穿过此处','transparent-opening':'移开前件后，两端之间有连续的原稿透明区域',
                      'unresolved':'可见端点、原稿颜料或隐藏曲线缺少一致的连续支持'}[status]}


if __name__=='__main__':
    cmd=argparse.ArgumentParser(description=__doc__);cmd.add_argument('project',type=Path);cmd.add_argument('output',type=Path)
    cmd.add_argument('--review',required=True);args=cmd.parse_args();record=inspect(args.project.resolve(),args.review)
    with args.output.open('x',encoding='utf8',newline='\n') as f:json.dump(record,f,ensure_ascii=False,indent=2);f.write('\n')
