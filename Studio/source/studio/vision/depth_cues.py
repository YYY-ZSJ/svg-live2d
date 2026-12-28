"""Monocular relative-depth votes. A depth hint is kept separate from a local T-junction."""
import cv2
import numpy as np
import onnxruntime as ort
from PIL import Image

from models import RGB_MEAN, RGB_STD, UNKNOWN_PART
from occlusion import CIRCLE

MIN_SCENE_DISPARITY_GAP = .012


class Depth:
    def __init__(self, file, options):
        self.session=ort.InferenceSession(str(file),options,providers=["CPUExecutionProvider"])

    def view(self, rgb):
        h,w=rgb.shape[:2]
        scale=min(518/min(h,w),1008/max(h,w))
        size=tuple(max(14,14*round(length*scale/14)) for length in (w,h))
        im=np.asarray(Image.fromarray(rgb).resize(size,Image.Resampling.BICUBIC),np.float32)
        tensor=((im-RGB_MEAN)/RGB_STD).transpose(2,0,1)[None]
        disparity=self.session.run(None,{self.session.get_inputs()[0].name:tensor})[0].squeeze()
        lo,hi=np.quantile(disparity,[.01,.99])
        normalized=np.clip((disparity-lo)/max(hi-lo,1e-6),0,1).astype(np.float32)
        return cv2.resize(normalized,(w,h))

    def views(self,rgb):
        return self.view(rgb),np.ascontiguousarray(self.view(rgb[:,::-1])[:,::-1])


def depth_order(labels,views,center,radius):
    votes=[]
    for r in (radius,2*radius):
        xy=np.rint(center+CIRCLE*r).astype(int)
        if np.any(xy<0) or np.any(xy >= [labels.shape[1],labels.shape[0]]):
            return None
        owners=labels[xy[:,1],xy[:,0]]
        ids,n=np.unique(owners,return_counts=True)
        # Ranking foreground against background alone says nothing about garment–limb ownership.
        ids=ids[(n>=5)&(ids!=0)&(ids!=UNKNOWN_PART)]
        if len(ids)<2:
            return None
        for view in views:
            d=view[xy[:,1],xy[:,0]]
            order=sorted(((float(np.median(d[owners==k])),int(k)) for k in ids),reverse=True)
            gap=order[0][0]-order[1][0]
            if gap<MIN_SCENE_DISPARITY_GAP:
                return None
            votes.append((order[0][1],set(k for _,k in order[1:]),gap))
    if len({v[0] for v in votes})!=1:
        return None
    behind=sorted(set.intersection(*(v[1] for v in votes)))
    if not behind:
        return None
    return {"at":np.asarray(center).round(2).tolist(),"source":"relative_depth","status":"depth_hint",
            "front":votes[0][0],"behind":behind,"radii":[radius,radius*2],
            "min_disparity_gap":round(min(v[2] for v in votes),5)}


def hints(rgb,parts,views,junctions):
    radius=max(5,round(min(parts.shape)*.012))
    edges=np.uint8(cv2.dilate(parts,None)!=cv2.erode(parts,None))
    mask=cv2.dilate(edges,np.ones((radius,radius),np.uint8))
    gray=cv2.cvtColor(rgb,cv2.COLOR_RGB2GRAY)
    corners=cv2.goodFeaturesToTrack(gray,500,.008,max(7,radius*1.5),mask=mask,blockSize=5)
    proposals=[np.asarray(j["at"]) for j in junctions]
    if corners is not None:
        proposals.extend(corners[:,0])
    seen=set()
    results=[]
    for center in proposals:
        cell=tuple(np.floor(center/radius).astype(int))
        if cell in seen:
            continue
        seen.add(cell)
        item=depth_order(parts,views,center,radius)
        if item:
            results.append(item)
    return results

