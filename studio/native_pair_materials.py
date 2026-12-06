"""Measure which native fills paint the sides of a confirmed pair of open strokes."""
import argparse
import json
from pathlib import Path
import subprocess

import cv2
import numpy as np
from observe import HERE
from native_pair_contributions import intersecting_fill_edges,paint_coverage
from ridge_paint import composed
from vision_capture import pixels,source_page
from vision_ink_companions import ALPHA,INFO,MAX_NEIGHBORS,isolated_alpha
from vision_native_orders import PROBE

MIN_SAMPLES=6
MIN_BOTH=.65
MIN_LEAD=.15
GRID_CELLS=14


def resample(points):
    delta=np.diff(points,axis=0);arc=np.r_[0,np.cumsum(np.linalg.norm(delta,axis=1))]
    keep=np.r_[True,np.diff(arc)>1e-8];arc=arc[keep];points=points[keep]
    if len(arc)<2:raise ValueError('可见源笔触没有长度')
    t=np.linspace(0,arc[-1],max(2,int(np.ceil(arc[-1]))+1))
    xy=np.column_stack([np.interp(t,arc,axis) for axis in points.T])
    direction=np.gradient(xy,axis=0);direction/=np.maximum(np.linalg.norm(direction,axis=1)[:,None],1e-8)
    return xy,np.column_stack([-direction[:,1],direction[:,0]])


def lookup(mask,points):
    h,w=mask.shape
    x,y=np.floor(points).astype(int).T
    good=(x>=0)&(x<w)&(y>=0)&(y<h)
    out=np.zeros(len(points),dtype=mask.dtype);out[good]=mask[y[good],x[good]]
    return out


def source_box(mask):
    x,y,w,h=cv2.boundingRect(mask.astype('uint8'))
    return [x,y,x+w,y+h]


def safe_pins(fill,excluded,spacing,origin,scale):
    # Non-driven visible boundaries act as contact evidence, sampled in uniform rest-space cells.
    edge=fill&~cv2.erode(fill.astype('uint8'),np.ones((3,3),'uint8')).astype(bool)
    y,x=np.where(edge&~excluded)
    if not len(x):return []
    p=np.column_stack([x+.5,y+.5]);cells=np.floor(p/spacing).astype(int)
    out=[]
    for key in np.unique(cells,axis=0):
        group=p[np.all(cells==key,axis=1)]
        near=group[np.argmin(np.sum((group-group.mean(axis=0))**2,axis=1))]
        out.append((origin+near/scale).round(5).tolist())
    return out


def inspect(project,connection,side):
    m=json.loads(project.read_bytes());s=m.get('structure',{});view=m['view']
    c=next((v for v in s.get('connections',[]) if v['id']==connection),None)
    if not c or c.get('status')!='confirmed':raise ValueError('请先局部确认需要复核材质的两段源笔触')
    fp=json.loads(subprocess.check_output(['node',str(HERE/'cli.mjs'),'fingerprint',str(project)]))['sha256']
    if c.get('review',{}).get('sourceFingerprint')!=fp:raise ValueError('端点确认的原画已经变化，请重新测量')
    if not 128<=side<=1536:raise ValueError('原稿测量长边支持 128 至 1536 像素')
    parts={v['id']:v for v in s['parts']};ids=[]
    for key in ('part','owner'):
        targets=parts[c[key]]['targets']
        if len(targets)!=1:raise ValueError('材质检索需要两个独立的原稿描边路径')
        ids.append(targets[0])
    with source_page(project,view,side,offline=True,white_background=False) as (page,w,h):
        rest_style=page.evaluate('()=>document.documentElement.style.cssText')
        info={v['id']:v for v in page.evaluate(INFO)};native={v['id']:v for v in page.evaluate(PROBE)}
        if any(k not in info or info[k]['fill']!='none' or info[k]['tag']!='path' or native[k]['reason'] for k in ids):
            raise ValueError('两端应为可独立测量的开放描边原件')
        original=None
        if any(v['reason'] in ('mix-blend-mode','source-filter','marker-instance') for v in native.values()):
            page.evaluate('s=>{document.documentElement.style.cssText=s;}',rest_style);original=composed(page)
        else:
            page.evaluate('ids=>nativePaint.contributors(ids)',ids);ink_shown=pixels(page)
        visible=[np.array(t['points']) for t in c['review']['visibleContours']]
        scale=np.array([w/view[2],h/view[3]]);origin=np.array(view[:2])
        sides=[];inks=[]
        for i,id_ in enumerate(ids):
            if original is None:ink,shown=isolated_alpha(page,id_)>=ALPHA,ink_shown[:,:,i]>=ALPHA
            else:ink,shown=paint_coverage(page,id_,original)
            inks.append(ink)
            xy,normal=resample((visible[i]-origin)*scale)
            width=lookup(cv2.distanceTransform(ink.astype('uint8'),cv2.DIST_L2,5),xy)
            radius=np.maximum(1,width)+2
            sides.append((lookup(shown,xy),xy+normal*radius[:,None],xy-normal*radius[:,None]))
        marked=inks[0]|inks[1];x,y,xx,yy=source_box(marked)
        gap=cv2.distanceTransform((~marked).astype('uint8'),cv2.DIST_L2,5)
        candidates=[k for k,v in info.items() if k not in ids and v['tag']=='path' and v['fill']!='none' and not native[k]['reason']
                    and v['box'][0]<=xx and v['box'][2]>=x and v['box'][1]<=yy and v['box'][3]>=y]
        prefiltered=len(candidates)>MAX_NEIGHBORS
        if prefiltered:candidates=intersecting_fill_edges(page,candidates,sides)
        if len(candidates)>MAX_NEIGHBORS:raise ValueError('两段描边邻近有超过 72 件候选色片，请指定更局部的可见笔触')
        rows=[]
        for target in candidates:
            if original is None:
                solid=isolated_alpha(page,target)>=ALPHA
                page.evaluate('id=>nativePaint.contributors([id])',target);shown=pixels(page)[:,:,0]>=ALPHA
            else:solid,shown=paint_coverage(page,target,original)
            if not solid.any():continue
            support=[]
            for valid,pos,neg in sides:
                a,b=lookup(solid,pos),lookup(solid,neg)
                actual=(a&~b&lookup(shown,pos))|(b&~a&lookup(shown,neg))
                n=int(valid.sum());hits=int((actual&valid).sum())
                support.append({'eligible':n,'edgeAndVisibleFill':hits,'fraction':round(hits/max(n,1),5)})
            if sum(v['edgeAndVisibleFill'] for v in support)<MIN_SAMPLES:continue
            l,t,r,b=source_box(solid);cell=max(r-l,b-t,xx-x,yy-y)/GRID_CELLS
            bounds=np.r_[origin+[l,t]/scale,origin+[r,b]/scale].tolist()
            rows.append({'target':target,'support':support,'minimumShare':min(v['fraction'] for v in support),
                         'bounds':bounds,'pins':safe_pins(shown,gap<=max(2*cell,3),max(2*cell,4),origin,scale)})
    rows.sort(key=lambda row:(-row['minimumShare'],row['target']))
    winner=None
    if rows and min(v['eligible'] for v in rows[0]['support'])>=MIN_SAMPLES and rows[0]['minimumShare']>=MIN_BOTH:
        lead=rows[0]['minimumShare']-(rows[1]['minimumShare'] if len(rows)>1 else 0)
        if lead>=MIN_LEAD:winner=rows[0]['target']
    return {'schema':1,'basis':'native-two-sided-fill-contribution','connection':connection,'ink':ids,'sourceFingerprint':fp,
            'sourceRevision':m['revision'],'pixelSize':[w,h],'inkBounds':np.r_[origin+[x,y]/scale,origin+[xx,yy]/scale].tolist(),
            'gridCells':GRID_CELLS,'suggested':winner,'candidates':rows,'candidateCountMeasured':len(candidates),
            'sourceMeasurement':'native-alpha-planes' if original is None else 'original-removal-and-single-source-alpha',
            'nativeEdgePrefilter':prefiltered,'unsupportedPaints':sum(bool(v['reason']) for v in native.values())}


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('project',type=Path);parser.add_argument('output',type=Path)
    parser.add_argument('--connection',required=True);parser.add_argument('--pixel-size',type=int,default=768)
    a=parser.parse_args();report=inspect(a.project,a.connection,a.pixel_size)
    with a.output.open('x',encoding='utf8',newline='\n') as f:json.dump(report,f,ensure_ascii=False,indent=2);f.write('\n')
