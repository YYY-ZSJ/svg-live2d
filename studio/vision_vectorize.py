"""Reconstruct editable visible SVG paint from quantized pixels. Hidden areas remain unknown."""
import hashlib
import tempfile
from collections import defaultdict
from pathlib import Path
from xml.etree import ElementTree as ET

import cv2
import numpy as np
from PIL import Image
from import_svg import import_project

def boundary_path(mask, origin):
    # Boundaries lie on pixel cell edges. Adjacent colors share the same integer coordinates.
    p=np.pad(mask,1);edges=defaultdict(set)
    neighbors=[p[:-2,1:-1],p[1:-1,2:],p[2:,1:-1],p[1:-1,:-2]]
    starts=[(0,0),(1,0),(1,1),(0,1)]
    dirs=[(1,0),(0,1),(-1,0),(0,-1)]
    for direction,(neighbor,(sx,sy)) in enumerate(zip(neighbors,starts)):
        ys,xs=np.nonzero(mask&~neighbor)
        for x,y in zip(xs.tolist(),ys.tolist()):edges[x+sx+origin[0],y+sy+origin[1]].add(direction)
    loops=[]
    while edges:
        start=next(iter(edges));point=start;direction=min(edges[point]);corners=[]
        while True:
            corners.append((point,direction));edges[point].remove(direction)
            if not edges[point]:del edges[point]
            dx,dy=dirs[direction];point=(point[0]+dx,point[1]+dy)
            if point==start:break
            # At a corner contact, keep the filled region on the right.
            direction=next(d for d in [(direction+1)%4,direction,(direction-1)%4] if d in edges[point])
        points=[pt for i,(pt,d) in enumerate(corners) if d!=corners[i-1][1]]
        loops.append('M'+'L'.join(f'{x} {y}' for x,y in points)+'Z')
    return ''.join(loops)

def vectorize(source,rgb,labels,materials):
    h,w=labels.shape
    img=Image.fromarray(rgb);quantized=img.quantize(colors=64,dither=Image.Dither.NONE)
    colors=np.asarray(quantized);palette=np.asarray(quantized.getpalette(),dtype=np.uint8).reshape(-1,3)
    # Respect uncertain material classes while preserving every painted pixel in the reconstruction.
    groups=np.where(labels==255,256+materials.astype(np.int32),labels)
    codes=np.zeros((h,w),np.uint32);table={};idx=0
    root=ET.Element('svg',xmlns="http://www.w3.org/2000/svg",viewBox=f"0 0 {w} {h}")
    for group in np.unique(groups):
        n,components,stats,_=cv2.connectedComponentsWithStats(np.uint8(groups==group),connectivity=8)
        for k in range(1,n):
            idx+=1;id_=f'region-{idx}';table[idx]=id_
            x,y,bw,bh,area=stats[k];crop=np.s_[y:y+bh,x:x+bw]
            component=components[crop]==k;codes[crop][component]=idx
            dest=ET.SubElement(root,'g',id=id_)
            for tone in np.unique(colors[crop][component]):
                r,g,b=palette[tone]
                ET.SubElement(dest,'path',fill=f'#{r:02x}{g:02x}{b:02x}',d=boundary_path(component&(colors[crop]==tone),(x,y)),attrib={'fill-rule':'evenodd'})
    with tempfile.TemporaryDirectory() as temp:
        out=Path(temp)/(source.stem+'.svg');ET.ElementTree(root).write(out,encoding='utf-8')
        model=import_project(out)
    reduced=palette[colors];error=np.abs(reduced.astype(float)-rgb.astype(float))
    model['provenance'].update(inputType="raster",imageSha256=hashlib.sha256(source.read_bytes()).hexdigest(),sourceRasterSize=list(Image.open(source).size),
        reconstruction={"palette":len(np.unique(colors)),"rgbMaeBeforeRender":round(float(error.mean()),4),"method":"visible pixel-cell boundary contours","regions":idx,"analysisSize":[w,h]},
        hiddenGeometry="unknown")
    return model,codes,table
