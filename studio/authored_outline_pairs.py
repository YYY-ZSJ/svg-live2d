"""Propose stroke pairs only where both visible ends follow an actually authored, locally visible fill border."""
from collections import defaultdict
from itertools import combinations

import cv2
import numpy as np
from hair_links import END_CLEARANCE_PX,sample_cubic,single_occluding_interval

SAMPLE_PX=.5
MIN_OUTSIDE_PX=4.
PROBE_LENGTH_PX=12.
EDGE_ERROR_PX=1.
MAX_CUBIC_ERROR_PX=1.25


def arc_samples(points,spacing,limit=None):
    length=np.r_[0.,np.cumsum(np.linalg.norm(np.diff(points,axis=0),axis=1))]
    end=length[-1] if limit is None else min(length[-1],limit)
    t=np.linspace(0,end,max(2,int(np.ceil(end/spacing))+1))
    return np.column_stack([np.interp(t,length,p) for p in points.T]),t


def curve_samples(cubic,path,spacing):
    if path is not None:return arc_samples(np.asarray(path),spacing)[0]
    control=np.asarray(cubic);speed=3*np.linalg.norm(np.diff(control,axis=0),axis=1).max()
    return sample_cubic(control,np.linspace(0,1,max(2,int(np.ceil(speed/spacing))+1)))


def contours_agree(first,second,tolerance):
    if len(first)==len(second) and np.array_equal(first,second):return True
    ds=np.linalg.norm(first[:,None,:]-second[None,:,:],axis=2)
    return max(ds.min(axis=0).max(),ds.min(axis=1).max())<=tolerance


def incident(points,ring,spacing,width):
    exterior,t=arc_samples(points,1.,PROBE_LENGTH_PX)
    if t[-1]<MIN_OUTSIDE_PX:return None
    # Trace length bounds the local arc search. A neighboring side of a thin closed
    # shape can be spatially closer even though it is far away along the same border.
    start=int(np.argmin(np.linalg.norm(ring-points[0],axis=1)))
    count=int(np.ceil((t[-1]+2*width+EDGE_ERROR_PX)/spacing))
    offsets=np.arange(-count,count+1)
    subset=ring[(start+offsets)%len(ring)]
    distances=np.linalg.norm(exterior[:,None,:]-subset[None,:,:],axis=2)
    matched=distances.argmin(axis=1);deviation=distances[np.arange(len(exterior)),matched]
    if deviation.max()>width+EDGE_ERROR_PX:return None
    shift=offsets[matched]-offsets[matched[0]];travel=shift[-1]*spacing
    orientation=np.sign(travel)
    if abs(travel)<.6*t[-1] or np.min(np.diff(shift)*orientation*spacing)<-EDGE_ERROR_PX:return None
    return {'index':(start+offsets[matched[0]])%len(ring),'direction':int(orientation),'tip':points[0],
            'maxDeviationPx':float(deviation.max()),'visibleRunPx':float(t[-1]),'halfWidth':width}


def cubic_for_arc(arc):
    pts,t=arc_samples(arc,SAMPLE_PX)
    if t[-1]<2*EDGE_ERROR_PX:return None
    length=float(t[-1]);t/=length;s=t[:,None]
    weights=np.hstack([3*s*(1-s)**2,3*s*s*(1-s)])
    middle,*_=np.linalg.lstsq(weights,pts-(1-s)**3*pts[0]-s**3*pts[-1],rcond=None)
    cubic=np.vstack([pts[0],middle,pts[-1]])
    error=float(np.linalg.norm(sample_cubic(cubic,t)-pts,axis=1).max())
    return cubic,error,length


def bridge(a,b,ring,spacing,mask,max_gap):
    if a['direction']==b['direction']:return None
    direction=-a['direction'];count=((b['index']-a['index'])*direction)%len(ring)
    if count<2 or count*spacing>2*max_gap:return None
    ids=(a['index']+direction*np.arange(count+1))%len(ring)
    arc=ring[ids].copy()
    # Two strokes may be printed slightly off the nominal fill edge. Propagate the
    # two measured signed offsets across the short occluded arc in its own normal frame.
    tangents=ring[(ids+1)%len(ring)]-ring[(ids-1)%len(ring)]
    normals=np.column_stack([-tangents[:,1],tangents[:,0]])/np.maximum(np.linalg.norm(tangents,axis=1)[:,None],1e-8)
    offsets=[np.dot(s['tip']-arc[i],normals[i]) for s,i in [(a,0),(b,-1)]]
    if abs(offsets[0]-offsets[1])>min(a['halfWidth'],b['halfWidth'])+EDGE_ERROR_PX:return None
    arc+=normals*np.linspace(*offsets,count+1)[:,None];arc[0]=a['tip'];arc[-1]=b['tip']
    xy=np.floor(arc).astype(int)
    if np.any(xy<0) or np.any(xy>=mask.shape[::-1]):return None
    cover=mask[xy[:,1],xy[:,0]];inside=np.flatnonzero(cover)
    if len(inside)<2 or not cover[inside[0]:inside[-1]+1].all():return None
    if max(inside[0],count-inside[-1])*spacing>END_CLEARANCE_PX:return None
    fit=cubic_for_arc(arc)
    if not fit:return None
    cubic,error,length=fit
    # One cubic is sometimes too coarse for a curl. Keep the observed short guide
    # for rendering in this case; leave the compact cubic as a transport-compatible proxy.
    points=None
    if error>MAX_CUBIC_ERROR_PX or not single_occluding_interval(cubic,mask):
        points=cv2.approxPolyDP(arc.astype('float32'),.20,False).reshape(-1,2)
        points[0]=arc[0];points[-1]=arc[-1]
        cells=np.floor(arc_samples(points,SAMPLE_PX)[0]).astype(int)
        if np.any(cells<0) or np.any(cells>=mask.shape[::-1]):return None
        membership=mask[cells[:,1],cells[:,0]];solid=np.flatnonzero(membership)
        if not len(solid) or not membership[solid[0]:solid[-1]+1].all():points=arc
    return cubic,points,{'fitMaxPx':round(error,4),'arcLengthPx':round(length,4),'endOffsetsPx':np.round(offsets,4).tolist(),
                  'visibleRunPx':[round(e['visibleRunPx'],3) for e in [a,b]],
                  'visibleMaximumBorderDistancePx':[round(e['maxDeviationPx'],4) for e in [a,b]]}


def outline_options(rows,traces,origin,step,mask,max_gap):
    result=defaultdict(list);indices={t['target']:i for i,t in enumerate(traces)}
    for row in rows:
        sampled,t=arc_samples((np.array(row['points'])-origin)/step,SAMPLE_PX)
        if t[-1]<2*MIN_OUTSIDE_PX:continue
        ring=sampled[:-1];spacing=t[-1]/len(ring);ends={}
        for e in row['ends']:
            i=indices[e['target']];side=e['side'];points=(np.array(traces[i]['points'])-origin)/step
            hit=incident(points[::-1] if side else points,ring,spacing,e['inkHalfWidthPx'])
            if hit:ends[i,side]=hit
        for a,b in combinations(sorted(ends),2):
            if a[0]==b[0]:continue
            candidate=bridge(ends[a],ends[b],ring,spacing,mask,max_gap)
            if candidate:
                cubic,path,evidence=candidate
                result[a,b].append((cubic,path,{**evidence,'source':row['source'],'subpath':row['subpath']}))
    return result


def resolve_outlines(existing,alternatives,candidates):
    if not candidates:return existing,alternatives
    competition=defaultdict(set)
    for a,b in candidates:competition[a].add(b);competition[b].add(a)
    picked=[];other=[];claimed=set()
    for (a,b),witnesses in candidates.items():
        cubic,path,_=witnesses[0]
        first=curve_samples(cubic,path,SAMPLE_PX)
        compatible=all(contours_agree(first,curve_samples(c,p,SAMPLE_PX),MAX_CUBIC_ERROR_PX) for c,p,_ in witnesses[1:])
        accepted=len(competition[a])==len(competition[b])==1 and compatible
        if accepted:claimed.update([a,b])
        record={'ends':[list(a),list(b)],'cubic':cubic.round(6).tolist(),'cost':min(v['fitMaxPx'] for _,_,v in witnesses),
                'status':'inferred' if accepted else 'alternative','outlines':[v for _,_,v in witnesses]}
        if path is not None:record['outlinePath']=path.tolist()
        (picked if accepted else other).append(record)
    for previous in [*existing,*alternatives]:
        pair=tuple(sorted(map(tuple,previous['ends'])))
        if pair in candidates:continue
        if previous['status']=='inferred' and not any(k in claimed for k in pair):picked.append(previous)
        else:other.append({**previous,'status':'alternative'})
    return picked,other
