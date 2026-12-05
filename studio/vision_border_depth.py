"""Propose local drawing order at a visible two-material border. Depth and paint order are independent hypotheses."""
from collections import defaultdict
import hashlib
import json
from pathlib import Path
import subprocess
import sys

import cv2
import numpy as np
import onnxruntime as ort

from observe import HERE
from vision_capture import pixels,source_page
from vision_material_orders import source_neighbors
from vision_native_orders import PROBE,RADIUS,components,dominant_ids

sys.path.insert(0,str(HERE/'vision'))
from depth_cues import Depth,MIN_SCENE_DISPARITY_GAP,depth_order
from occlusion import CIRCLE
from weights import FILES,checkpoint

BASIS='visible-border-depth-and-source-rank'
KINDS=('unknown','hair','face','skin','clothing','accessory','body')
MIN_PAINTER_VOTE=.80


def two_sided_borders(labels,codes):
    """Adjacent visible material pixels; bridge only a single unassigned antialias pixel."""
    borders={};h,w=labels.shape
    for vertical in (False,True):
        a=labels.T if vertical else labels;c=codes.T if vertical else codes
        for step in (1,2):
            left,right=a[:,:-step],a[:,step:]
            known=(left>0)&(right>0)&(left!=right)
            if step==2:known&=c[:,1:-1]==0
            y,x=np.nonzero(known)
            pair=np.minimum(left[y,x],right[y,x])*len(KINDS)+np.maximum(left[y,x],right[y,x])
            for key in np.unique(pair):
                i,j=divmod(int(key),len(KINDS))
                if (i,j) not in borders:borders[i,j]=np.zeros((h,w),bool)
                mask=borders[i,j].T if vertical else borders[i,j]
                sel=pair==key;xx=x[sel];yy=y[sel];mask[yy,xx]=True;mask[yy,xx+step]=True
    return borders


def rank_hint(labels,ranks,center,radius,pair):
    votes=[];first,second=pair
    for r in (radius,2*radius):
        xy=np.rint(center+CIRCLE*r).astype(int)
        if np.any(xy<0) or np.any(xy>=[labels.shape[1],labels.shape[0]]):return None
        kinds=labels[xy[:,1],xy[:,0]]
        if set(np.unique(kinds))-{0,first,second}:return None
        z=ranks[xy[:,1],xy[:,0]];a=z[kinds==first];b=z[kinds==second]
        if min(len(a),len(b))<5:return None
        votes.append(float(np.mean(a[:,None]>b[None,:])))
    if min(votes)>=MIN_PAINTER_VOTE:return first,min(votes)
    if 1-max(votes)>=MIN_PAINTER_VOTE:return second,1-max(votes)
    return None


def contacts(mask,radius):
    y,x=np.nonzero(mask);width=mask.shape[1]
    keys=(y//radius)*((width+radius-1)//radius)+x//radius
    order=np.argsort(keys,kind='stable');starts=np.flatnonzero(np.r_[True,np.diff(keys[order])!=0])
    for ids in np.split(order,starts[1:]):
        xx=x[ids];yy=y[ids];i=np.argmin((xx-xx.mean())**2+(yy-yy.mean())**2)
        yield np.array([xx[i],yy[i]]),yy,xx


def assess(labels,ranks,views,codes,items,owners,view,diagnostics):
    h,w=labels.shape;radius=max(5,round(min(h,w)*.012));kernel=cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(2*RADIUS+1,)*2)
    result={key:[] for key in ('sourceRank','depth','agreement')};trials=[]
    for pair,border in two_sided_borders(labels,codes).items():
        masks=defaultdict(lambda:np.zeros(labels.shape,bool));points=[];i,j=pair
        for center,yy,xx in contacts(border,radius):
            rank=rank_hint(labels,ranks,center,radius,pair)
            dep=depth_order(labels,views,center,radius)
            if dep and (len(dep['behind'])!=1 or set([dep['front'],*dep['behind']])!=set(pair)):dep=None
            which={'sourceRank':rank[0] if rank else None,'depth':dep['front'] if dep else None}
            which['agreement']=which['depth'] if which['depth']==which['sourceRank'] else None
            for basis,front in which.items():
                if front is not None:masks[basis,front][yy,xx]=True
            points.append({'at':center.tolist(),'sourceFront':KINDS[rank[0]] if rank else None,
                'sourceVote':round(rank[1],5) if rank else None,'depthFront':KINDS[dep['front']] if dep else None,
                'minDisparity':dep['min_disparity_gap'] if dep else None})
        trials.append({'materials':[KINDS[i],KINDS[j]],'radiusPixels':radius,'windows':points})
        for (method,f),mask in masks.items():
            if method!='agreement' and not diagnostics:continue
            front,behind=KINDS[f],KINDS[i if f==j else j]
            for region in components(mask,view,w,h):
                k=json.dumps([method,front,behind,region['runs']],separators=(',',':')).encode()
                result[method].append({**region,'id':'border/'+hashlib.sha256(k).hexdigest()[:24],
                    'front':front,'behind':behind,'status':'candidate',
                    **source_neighbors(region,codes,items,owners,front,behind,kernel)})
    return result,trials


def depth_model():
    opts=ort.SessionOptions();opts.intra_op_num_threads=4;opts.inter_op_num_threads=1
    return Depth(checkpoint('depth.onnx',offline=True),opts)


def measure_border_depth(project,side,*,expert=None,diagnostics=None):
    if not 32<=side<=2048:raise ValueError('采样长边须在 32 到 2048 之间')
    m=json.loads(Path(project).read_bytes());view=m['view']
    state=json.loads(subprocess.check_output(['node',str(HERE/'cli.mjs'),'material-input',str(project)]))
    owners={i:k for i,k,_ in state['owners']}
    if len(set(owners.values()))<2:raise ValueError('请先取得或确认两种可见材质归属')
    with source_page(project,view,side,offline=True) as (page,w,h):
        image=pixels(page);items=page.evaluate(PROBE);ids={r['code']:r['id'] for r in items}
        codes=dominant_ids(page,h,w,ids)
    labels=np.zeros((h,w),np.uint8);ranks=np.zeros((h,w),np.int32)
    lookup={item['code']:(rank,KINDS.index(owners[item['id']])) for rank,item in enumerate(items,1)
            if item['id'] in owners and not item['reason']}
    values,locations=np.unique(codes,return_inverse=True)
    ranks[:]=np.array([lookup.get(k,(0,0))[0] for k in values],dtype=np.int32)[locations.reshape(h,w)]
    labels[:]=np.array([lookup.get(k,(0,0))[1] for k in values],dtype=np.uint8)[locations.reshape(h,w)]
    skip=sorted({r['reason'] for r in items if r['reason'] in ('mix-blend-mode','source-filter','marker-instance')})
    results={k:[] for k in ('sourceRank','depth','agreement')};trials=[]
    if not skip:
        views=(expert or depth_model()).views(image)
        results,trials=assess(labels,ranks,views,codes,ids,owners,view,diagnostics is not None)
    if diagnostics is not None:diagnostics.update(results)
    return {'schema':1,'basis':BASIS,'space':'svg-rest-user','view':view,'pixelSize':[w,h],**state,
        'imageSha256':hashlib.sha256(image.tobytes()).hexdigest(),'depthWeightSha256':FILES['depth.onnx'][1],
        'candidates':results['agreement'],'trials':trials,'unsupported':[{'target':r['id'],'reason':r['reason']} for r in items if r['reason']],
        'budget':{'sceneAbstention':','.join(skip) or None},'thresholds':{'minimumRankVote':MIN_PAINTER_VOTE,'minimumDepthGap':MIN_SCENE_DISPARITY_GAP}}
