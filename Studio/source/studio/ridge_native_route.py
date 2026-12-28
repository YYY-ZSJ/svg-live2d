"""Find an observed route entirely inside the lifted native front, confined to the measured original pigment."""
import heapq
import math

import cv2
import numpy as np

END_RADIUS = 6
MAX_VISITS = 65536
STEPS = tuple((x,y,math.hypot(x,y)) for y in (-1,0,1) for x in (-1,0,1) if x or y)


def incident_pixels(labels, point, visible_surface=None):
    x,y=np.rint(point).astype(int);h,w=labels.shape;r=END_RADIUS
    x0,y0=max(0,x-r),max(0,y-r);subset=labels[y0:y+r+1,x0:x+r+1]
    if visible_surface is not None:
        if not (0<=x<w and 0<=y<h and visible_surface[y,x]):return {}
        yy,xx=np.indices(subset.shape)
        nearby=(xx+x0-point[0])**2+(yy+y0-point[1])**2<=r*r
        valid=visible_surface[y0:y+r+1,x0:x+r+1]&nearby
        _,walk=cv2.connectedComponents(np.uint8(valid))
        subset=np.where(walk==walk[y-y0,x-x0],subset,0)
    yy,xx=np.nonzero(subset);coords=np.column_stack([xx+x0,yy+y0])
    by_label={}
    for d,(px,py) in sorted(zip(np.linalg.norm(coords-point,axis=1),coords.tolist()),key=lambda a:a[0]):
        if d>r:break
        by_label.setdefault(int(labels[py,px]),((px,py),d))
    return by_label


def shortest_route(labels, label, start, end):
    """8-connected A*: a successful path is independently checkable against the original pixels."""
    h,w=labels.shape;length={start:0.};parent={};queue=[(math.dist(start,end),0.,start)]
    visited=0
    while queue and visited<MAX_VISITS:
        _,cost,p=heapq.heappop(queue)
        if cost!=length[p]:continue
        visited+=1
        if p==end:
            seq=[p]
            while p!=start:
                p=parent[p];seq.append(p)
            return np.array(seq[::-1],np.int32),False
        for dx,dy,step in STEPS:
            q=(p[0]+dx,p[1]+dy)
            if not (0<=q[0]<w and 0<=q[1]<h and labels[q[1],q[0]]==label):continue
            proposal=cost+step
            if proposal<length.get(q,math.inf):
                length[q]=proposal;parent[q]=p
                heapq.heappush(queue,(proposal+math.dist(q,end),proposal,q))
    return None,bool(queue)


def observed_route(surface, front, ends, origin, scale, *, require_visible_taps=False):
    _,labels=cv2.connectedComponents(np.uint8(surface&front))
    visible=surface if require_visible_taps else None
    begin,finish=(incident_pixels(labels,p,visible) for p in ends)
    common=sorted(begin.keys()&finish.keys(),key=lambda k:(begin[k][1]+finish[k][1],k))
    interior=cv2.erode(front.astype('uint8'),np.ones((5,5),np.uint8)).astype(bool)
    limited=False
    for label in common:
        a,b=begin[label][0],finish[label][0]
        if a==b:continue
        path,hit_limit=shortest_route(labels,label,a,b);limited|=hit_limit
        if path is None or not interior[path[:,1],path[:,0]].any():continue
        steps=np.diff(path,axis=0);length=np.linalg.norm(steps,axis=1).sum()
        if length>2*np.linalg.norm(np.subtract(a,b))+END_RADIUS:continue
        # Only remove collinear pixel steps. A fitted Bézier can leave the measured paint.
        keep=np.r_[True,np.any(steps[1:]!=steps[:-1],axis=1),True]
        return {'points':(origin+(path[keep]+.5)/scale).round(6).tolist(),'samples':len(path),'connectedPaintPixels':int((labels==label).sum()),
                'lengthPx':round(float(length),3),'maximumTipClearancePx':round(float(max(begin[label][1],finish[label][1])),3),
                'basis':'8-connected measured source pixels inside the removed front'},limited
    return None,limited
