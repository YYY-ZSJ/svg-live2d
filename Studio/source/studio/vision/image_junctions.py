"""RGB T-junction evidence independent of a three-class meeting in the semantic mask."""
import cv2
import numpy as np

from occlusion import CIRCLE
from models import UNKNOWN_PART


def three_rays(distance, xy, radius):
    sample=np.rint(xy+CIRCLE*radius).astype(int)
    hits=distance[sample[:,1],sample[:,0]]<=1.15
    starts=np.flatnonzero(hits & ~np.roll(hits,1))
    if len(starts)!=3:
        return None
    rays=[]
    for i in starts:
        end=i+1
        while hits[end%len(hits)]:
            end+=1
        ray=CIRCLE[np.arange(i,end)%len(hits)].mean(axis=0)
        rays.append(ray/max(np.linalg.norm(ray),1e-7))
    rays=np.asarray(rays)
    pairs=((0,1,2),(1,2,0),(2,0,1))
    dot,i,j,k=min((rays[i]@rays[j],i,j,k) for i,j,k in pairs)
    if dot>-.91 or max(abs(rays[k]@rays[i]),abs(rays[k]@rays[j]))>.77:
        return None
    return rays[k],-dot


def rgb_orders(rgb, parts):
    gray=cv2.cvtColor(rgb,cv2.COLOR_RGB2GRAY)
    gray=cv2.GaussianBlur(gray,(3,3),.7)
    edges=cv2.Canny(gray,23,60,L2gradient=True)
    distance=cv2.distanceTransform(np.uint8(edges==0),cv2.DIST_L2,5)
    r=max(5,round(min(parts.shape)*.008))
    reach=r*2+2
    k=np.ones((3,3),np.uint8)
    border=np.uint8(cv2.dilate(parts,k)!=cv2.erode(parts,k))
    search=cv2.dilate(border,np.ones((2*r+1,)*2,np.uint8))
    search[:reach]=0;search[-reach:]=0;search[:,:reach]=0;search[:,-reach:]=0
    corners=cv2.goodFeaturesToTrack(gray,2200,.006,max(3,r*.75),mask=search,blockSize=5)
    if corners is None:
        return []
    out=[]
    for xx,yy in corners[:,0]:
        best=None
        for dx,dy in ((0,0),(-1,0),(1,0),(0,-1),(0,1)):
            xy=np.array([xx+dx,yy+dy])
            a=three_rays(distance,xy,r)
            if a is None:
                continue
            b=three_rays(distance,xy,r*2)
            if b is None or a[0]@b[0]<.93:
                continue
            strength=min(a[1],b[1])*float(a[0]@b[0])
            if best is None or strength>best[0]:
                best=strength,xy,-(a[0]+b[0])/np.linalg.norm(a[0]+b[0])
        if best is None:
            continue
        quality,xy,frontward=best
        sample=np.rint(xy+CIRCLE*(1.5*r)).astype(int)
        ring=parts[sample[:,1],sample[:,0]]
        side=CIRCLE@frontward
        cap=ring[side>.28]
        counts=np.bincount(cap)
        front=int(counts.argmax())
        rear_values,rear_counts=np.unique(ring[side<-.28],return_counts=True)
        behind=[int(i) for i,n in zip(rear_values,rear_counts) if i not in (front,UNKNOWN_PART) and n>=3]
        identifiable=bool(front not in (0,UNKNOWN_PART) and counts[front]>=.82*len(cap) and behind)
        item={"at":xy.astype(int).tolist(),"radii":[r,2*r],"source":"rgb_contours",
              "status":"supported" if identifiable else "direction_only",
              "front_direction":frontward.round(4).tolist(),"straightness":round(float(quality),4)}
        if identifiable:
            item.update(front=front,behind=behind)
        out.append(item)
    return out

