"""Reconstruct editable visible SVG paint from quantized pixels. Hidden areas remain unknown."""
import hashlib
import tempfile
from collections import defaultdict
from pathlib import Path
from xml.etree import ElementTree as ET

import cv2
import numpy as np
from PIL import Image, ImageOps
from import_svg import import_project

def trace_loops(edges):
    dirs=[(1,0),(0,1),(-1,0),(0,-1)]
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


def paint_contours(component,paints,origin):
    # Visit the pixels of each ink/opacity just once. Transparent antialiasing can
    # add hundreds of distinct paints even inside one connected semantic region.
    values=np.pad(np.where(component,paints.astype(np.int32),-1),1,constant_values=-1)
    ys,xs=np.nonzero(component)
    inks=paints[ys,xs];order=np.argsort(inks,kind='stable')
    runs=np.split(order,np.flatnonzero(np.diff(inks[order]))+1)
    sides=[(0,-1,0,0),(1,0,1,0),(0,1,1,1),(-1,0,0,1)]
    for run in runs:
        ink=int(inks[run[0]]);y,x=ys[run],xs[run];edges=defaultdict(set)
        for direction,(dx,dy,sx,sy) in enumerate(sides):
            exposed=values[y+1+dy,x+1+dx]!=ink
            px=x[exposed]+origin[0]+sx;py=y[exposed]+origin[1]+sy
            for pt in zip(px.tolist(),py.tolist()):edges[pt].add(direction)
        yield ink,trace_loops(edges)

def sampled_ink(source,rgb):
    h,w=rgb.shape[:2]
    with Image.open(source) as original:
        source_size=original.size
        sample=ImageOps.exif_transpose(original).convert('RGBA')
        if sample.size!=(w,h):sample=sample.resize((w,h),Image.Resampling.LANCZOS)
        rgba=np.asarray(sample)
    alpha=rgba[:,:,3]
    return (rgb if np.all(alpha==255) else rgba[:,:,:3]),alpha,source_size


def quantize_visible(ink,visible):
    colors=np.zeros(visible.shape,dtype=np.uint8)
    if not np.any(visible):return colors,np.zeros((1,3),dtype=np.uint8)
    # Hidden RGB must not spend colors from the visible palette.
    samples=ink if np.all(visible) else ink[visible].reshape(-1,1,3)
    quantized=Image.fromarray(samples).quantize(colors=64,dither=Image.Dither.NONE)
    colors[visible]=np.asarray(quantized).ravel()
    return colors,np.asarray(quantized.getpalette(),dtype=np.uint8).reshape(-1,3)


def vectorize(source,rgb,labels,materials):
    h,w=labels.shape
    ink,alpha,source_size=sampled_ink(source,rgb)
    visible=alpha>0
    colors,palette=quantize_visible(ink,visible)
    paints=colors.astype(np.uint16)*256+alpha
    # Respect uncertain material classes while preserving every painted pixel in the reconstruction.
    groups=np.where(labels==255,256+materials.astype(np.int32),labels)
    codes=np.zeros((h,w),np.uint32);table={};idx=0
    root=ET.Element('svg',{'data-svg-live2d-draft':'pixel-cell'},xmlns="http://www.w3.org/2000/svg",viewBox=f"0 0 {w} {h}")
    for group in np.unique(groups[visible]):
        n,components,stats,_=cv2.connectedComponentsWithStats(np.uint8((groups==group)&visible),connectivity=8)
        for k in range(1,n):
            idx+=1;id_=f'region-{idx}';table[idx]=id_
            x,y,bw,bh,area=stats[k];crop=np.s_[y:y+bh,x:x+bw]
            component=components[crop]==k;codes[crop][component]=idx
            dest=ET.SubElement(root,'g',id=id_)
            for paint,path in paint_contours(component,paints[crop],(x,y)):
                tone,opacity=divmod(paint,256)
                r,g,b=palette[tone]
                attrs={'fill-rule':'evenodd'}
                if opacity!=255:attrs['fill-opacity']=format(opacity/255,'.8g')
                ET.SubElement(dest,'path',fill=f'#{r:02x}{g:02x}{b:02x}',d=path,attrib=attrs)
    with tempfile.TemporaryDirectory() as temp:
        out=Path(temp)/(source.stem+'.svg');ET.ElementTree(root).write(out,encoding='utf-8')
        model=import_project(out)
    error=np.abs(palette[colors[visible]].astype(float)-ink[visible])
    model['provenance'].update(inputType="raster",imageSha256=hashlib.sha256(source.read_bytes()).hexdigest(),sourceRasterSize=list(source_size),
        reconstruction={"palette":len(np.unique(colors[visible])),"rgbMaeBeforeRender":round(float(error.mean()),4) if error.size else 0,
            "method":"visible pixel-cell boundary contours","regions":idx,"analysisSize":[w,h],"coverage":"source-alpha8",
            "transparentCells":int((~visible).sum()),"partialCells":int(((alpha>0)&(alpha<255)).sum())},
        hiddenGeometry="unknown")
    return model,codes,table
