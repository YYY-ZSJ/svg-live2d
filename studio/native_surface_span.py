"""Check an operator's three points against visible source pixels and the lifted native composition."""
import argparse
import json
from pathlib import Path

import cv2
import numpy as np
from ridge_native_route import observed_route
from ridge_paint import opened_surface
from source_samples import sample


def inspect(project,points,side):
    if not isinstance(points,list) or len(points)!=3:raise ValueError('请依次指定前件、第一端和第二端')
    if not 128<=side<=1536:raise ValueError('检查长边应为 128 至 1536 像素')
    reference=sample(project,points,side)
    front,a,b=reference['samples'];w,h=reference['size'];view=reference['view']
    if any(p['pixel'] is None or p['state']=='outside-view' for p in (front,a,b)):raise ValueError('三个取样点都应位于原画内')
    if len({tuple(p['pixel']) for p in (front,a,b)})!=3:raise ValueError('前件和两个可见端点须占据三个不同像素')
    report={'basis':'operator-three-points','space':'svg-rest-user','sourceRevision':reference['sourceRevision'],
            'sourceFingerprint':reference['sourceFingerprint'],'view':view,'pixelSize':[w,h],
            'alphaSha256':reference['alphaSha256'],'samples':reference['samples'],'front':front['target'],
            'target':None,'status':'unresolved','nativePixelRoute':None,'semanticHair':'unknown'}
    if front['state']!='paint-observed':return {**report,'reason':'前件点击处缺少可辨认的原画绘片'}
    if any(s['state']=='unresolved-paint' for s in (a,b)):return {**report,'reason':'端点的原画归属仍有歧义，请移到清楚可见的像素'}
    if front['target'] in (a['target'],b['target']):return {**report,'reason':'至少一个端点仍落在前件本身，请选择遮挡外的两侧'}
    if a['target']!=b['target']:return {**report,'status':'different-visible-sources','reason':'两个端点分属不同的可见来源；可另行核对两段原生描边'}
    target=a['target']
    measured,reason=opened_surface(project,view,side,front['target'],target,None,[w,h],require_dominant=True)
    if reason:return {**report,'reason':reason}
    surface,coverage,mode=measured
    _,labels=cv2.connectedComponents(np.uint8(coverage))
    fx,fy=front['pixel'];component=labels[fy,fx]
    report.update(target=target,measurement=mode)
    if not component:return {**report,'reason':'显隐该前件后，点击处没有可测的绘制贡献'}
    footprint=labels==component;ends=np.array([a['pixel'],b['pixel']])
    if footprint[ends[:,1],ends[:,0]].any():return {**report,'reason':'端点仍在前件的实际影响区，请点选外侧'}
    scale=np.array([w,h])/view[2:]
    route,limited=observed_route(surface,footprint,ends,np.array(view[:2]),scale,require_visible_taps=True)
    if not route:
        return {**report,'routeSearchLimitReached':limited,'reason':'两点之间缺少经过该前件、并与两个可见像素相连的原画路线'}
    return {**report,'status':'existing-paint' if target else 'transparent-opening','nativePixelRoute':route,
            'routeSearchLimitReached':limited,'reason':'实际显露的同一绘片连接两端' if target else '实际显露的透明区域连接两端'}


if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('project',type=Path);ap.add_argument('output',type=Path)
    ap.add_argument('--points',type=Path,required=True,help='JSON 中依次放置前件、第一端、第二端的原始 SVG 坐标')
    ap.add_argument('--pixel-size',type=int,default=768);args=ap.parse_args()
    try:result=inspect(args.project.resolve(),json.loads(args.points.read_bytes()),args.pixel_size)
    except ValueError as error:ap.exit(2,str(error)+'\n')
    with args.output.open('x',encoding='utf8',newline='\n') as out:json.dump(result,out,ensure_ascii=False,indent=2);out.write('\n')
