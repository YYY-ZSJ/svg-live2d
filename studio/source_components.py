"""Visible connected pixels of one dominant SVG paint in a fixed rest view."""
from collections import defaultdict
import hashlib

import cv2
import numpy as np


def pixel_region(labels,label,stats,view,w,h):
    x,y,width,height,area=map(int,stats)
    runs=[]
    for j,row in enumerate(labels[y:y+height,x:x+width]==label):
        transitions=np.diff(np.r_[False,row,False].astype('int8'))
        for left,right in zip(np.flatnonzero(transitions==1),np.flatnonzero(transitions==-1)):
            runs.append([y+j,x+int(left),x+int(right)])
    sx,sy=view[2]/w,view[3]/h
    return {'supportPixels':area,'runs':runs,'bounds':[view[0]+x*sx,view[1]+y*sy,
            view[0]+(x+width)*sx,view[1]+(y+height)*sy]}


def sampled_islands(codes,rows,view):
    by_code=defaultdict(list)
    for row in rows:
        if row.get('target'):
            x,y=row['pixel'];by_code[int(codes[y,x])].append(row)
    h,w=codes.shape;regions=[]
    for code,samples in by_code.items():
        mask=(codes==code).astype('uint8')
        _,labels,stats,_=cv2.connectedComponentsWithStats(mask,connectivity=8)
        total=int(mask.sum());seen={}
        for row in samples:
            x,y=row['pixel'];label=int(labels[y,x])
            if label not in seen:
                region=pixel_region(labels,label,stats[label],view,w,h)
                digest=hashlib.sha256(np.asarray(region['runs'],dtype='<i4').tobytes()).hexdigest()
                seen[label]=len(regions)
                regions.append({**region,'target':row['target'],'totalVisiblePixels':total,'runsSha256':digest})
            row['island']=seen[label]
    return regions
