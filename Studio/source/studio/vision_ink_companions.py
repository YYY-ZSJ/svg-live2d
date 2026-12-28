"""Measure separate source paths that contribute ink along a specified SVG surface."""
import argparse
import json
import subprocess
from pathlib import Path

import cv2
import numpy as np
from observe import HERE
from vision_capture import pixels, source_page
from vision_native_orders import PROBE


# All raster tolerances refer to this normalized observation, not character coordinates.
SIDE = 768
EDGE_RADIUS = 3
MIN_SUPPORT = 6
NEAR_WHOLE = .90
ALPHA = 32
VISIBLE = 20
MAX_RADIUS = 2.6
MIN_SHARED_FILL = .82
MAX_NEIGHBORS = 72
ELLIPSE = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2*EDGE_RADIUS+1,)*2)


def rings_for(mask, view):
    h, w = mask.shape
    # Upsampling the binary stencil records its pixel edges, including thin and single-cell holes.
    contours, _ = cv2.findContours(cv2.resize(mask.astype('uint8'), (2*w, 2*h),
                                              interpolation=cv2.INTER_NEAREST),
                                   cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)
    result = []
    for contour in contours:
        points = cv2.approxPolyDP(contour, .8, True).reshape(-1,2)
        if len(points) < 3: continue
        coords = (points+.5)*np.array(view[2:])/[2*w,2*h]+view[:2]
        result.append(np.round(coords,5).tolist())
    return result


def scope_mask(shape, view, polygon):
    mask = np.ones(shape, 'uint8')
    if polygon is not None:
        pts = np.asarray(polygon, dtype=float)
        if pts.ndim!=2 or pts.shape[1]!=2 or not 3<=len(pts)<=256 or not np.isfinite(pts).all():
            raise ValueError('局部选区需要 3 至 256 个静止 SVG 点')
        pix = (pts-np.array(view[:2]))*np.array(shape[::-1])/view[2:]
        mask.fill(0)
        cv2.fillPoly(mask, [np.clip(np.rint(16*pix),-2**28,2**28).astype('int32')], 1, shift=4)
    return mask.astype(bool)


INFO = """() => {
  const svg=document.documentElement, hidden=new Map();
  const paths=[...svg.querySelectorAll('path,rect,circle,ellipse,polygon,polyline,line,use,text,image')]
    .filter(p=>p.id&&!p.closest('defs,mask,clipPath,pattern,marker,symbol'));
  window.inkAlone=id=>{
    for(const [node,css] of hidden) node.style.cssText=css;
    hidden.clear();
    if(id) for(const p of paths) if(p.id!==id){hidden.set(p,p.style.cssText);p.style.setProperty('display','none','important');}
  };
  return paths.map(p=>{const r=p.getBoundingClientRect(),style=getComputedStyle(p);
    return {id:p.id,tag:p.localName,box:[r.left,r.top,r.right,r.bottom],fill:style.fill,stroke:style.stroke};
  });
}"""


def isolated_alpha(page, id_):
    page.evaluate('id=>nativePaint.contributors([id])',id_)
    page.evaluate('id=>inkAlone(id)',id_)
    try:return pixels(page)[:,:,0].copy()
    finally:page.evaluate('()=>inkAlone(null)')


def removal_planes(page, owner, target):
    page.evaluate('ids=>nativePaint.contributors(ids)',[target,owner])
    mixed=pixels(page).astype('int16')
    try:
        page.evaluate('k=>nativePaint.hide(k)',owner);under=pixels(page)[:,:,0].astype('int16')
        page.evaluate('k=>nativePaint.hide(k)',target);behind=pixels(page)[:,:,1].astype('int16')
    finally:page.evaluate('()=>nativePaint.hide(null)')
    return mixed,under,behind


def classify(coverage, thickness, globally_broad, coextensive, paint_overlap):
    status='local-review';why='continues-outside-owner-contour'
    if coextensive and paint_overlap>=MIN_SUPPORT:
        status='surface-review';why='same-fill-and-bidirectional-area-overlap'
    elif thickness>MAX_RADIUS or (globally_broad and paint_overlap<MIN_SUPPORT):
        status='withheld';why='broad-surface'
    elif coverage>=NEAR_WHOLE and not globally_broad:
        if paint_overlap>=MIN_SUPPORT:status='whole-candidate';why='thin-contour-with-native-overlap'
        else:why='touch-without-observed-underpaint'
    return status,why


def inspect_ink(page, owner, target, info, solid, owner_area, band, region, view, use_drawn_region):
    ink=isolated_alpha(page,target)>=ALPHA
    local=ink & band
    if np.count_nonzero(local)<MIN_SUPPORT:return None
    mixed,under,behind=removal_planes(page,owner,target)
    radii=cv2.distanceTransform(ink.astype('uint8'),cv2.DIST_L2,cv2.DIST_MASK_PRECISE)
    visible=local & (mixed[:,:,0]>=VISIBLE)
    touch=int(visible.sum());total=int(ink.sum())
    if touch<MIN_SUPPORT:return None
    coverage=float(local.sum()/total);thickness=float(np.percentile(radii[local],90))
    under_count=int((local & (under-mixed[:,:,0]>=VISIBLE)).sum())
    front_count=int((local & (behind-mixed[:,:,1]>=VISIBLE)).sum())
    # Long thin coloured fills often belong to a neighbouring lock. Geometric contact alone
    # is left for review; whole-object proposals also require measured over/under paint.
    globally_broad=np.percentile(radii[ink],90)>MAX_RADIUS
    overlap=int(np.count_nonzero(ink&solid))
    matched_fill=info[target]['fill']==info[owner]['fill'] and info[target]['fill']!='none' and 'url(' not in info[target]['fill']
    coextensive=matched_fill and min(overlap/total,overlap/owner_area)>=MIN_SHARED_FILL
    status,why=classify(coverage,thickness,globally_broad,coextensive,under_count+front_count)
    decision={'target':target,'decision':status,'reason':why,'inkPixels':total,'visibleEdgePixels':touch,
                 'inBandFraction':round(coverage,5),'radiusP90':round(thickness,4),
                 'overlapFractionOfInk':round(overlap/total,5),'overlapFractionOfOwner':round(overlap/owner_area,5),
                 'ownerOverInkPixels':under_count,'inkOverOwnerPixels':front_count}
    if status=='local-review':
        # Complete the measured brush cross section. Clipping exactly at the owner's
        # search radius can leave half of a thick antialiased outline at rest.
        reach=2*int(np.ceil(thickness))+1
        spread=cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(2*reach+1,)*2)
        near_ink=cv2.dilate(ink.astype('uint8'),ELLIPSE).astype(bool)
        stencil=near_ink&region
        if not use_drawn_region:stencil&=cv2.dilate(local.astype('uint8'),spread).astype(bool)
        decision.update(stencil=rings_for(stencil,view),crossSectionReach=reach,
                        stencilBasis='user-drawn-region' if use_drawn_region else 'measured-edge-cross-section')
    return decision


def inspect(project, owner, *, side=SIDE, polygon=None, targets=None, use_drawn_region=False):
    if not isinstance(owner,str) or not owner: raise ValueError('需要独立的源绘片 ID')
    if not 128<=side<=1536: raise ValueError('观察长边需要在 128 至 1536 像素内')
    if use_drawn_region and polygon is None:raise ValueError('复核整段时需要在原画上圈选范围')
    model=json.loads(project.read_text(encoding='utf-8-sig'));view=model['view']
    fp=json.loads(subprocess.check_output(['node',str(HERE/'cli.mjs'),'fingerprint',str(project)]))['sha256']
    with source_page(project,view,side,offline=True) as (page,w,h):
        info={v['id']:v for v in page.evaluate(INFO)}
        native={v['id']:v for v in page.evaluate(PROBE)}
        if owner not in info or info[owner]['tag']!='path':raise ValueError('请选择有原生轮廓的可见源 path')
        if native[owner]['reason']:raise ValueError('不支持此源件的绘制组合 '+native[owner]['reason'])
        blocked={v['reason'] for v in native.values()} & {'source-filter','mix-blend-mode','marker-instance'}
        if blocked:raise ValueError('此图存在可跨越对象边界的绘制效果 '+', '.join(sorted(blocked)))
        alpha=isolated_alpha(page,owner)
        if not np.any(alpha>=ALPHA):raise ValueError('此分辨率下源件没有足够可见面积')
        region=scope_mask((h,w),view,polygon)
        solid=alpha>=ALPHA;owner_area=int(solid.sum());binary=solid.astype('uint8')
        band=(cv2.dilate(binary,ELLIPSE)!=cv2.erode(binary,ELLIPSE)) & region
        coords=cv2.findNonZero(band.astype('uint8'))
        if coords is None:raise ValueError('局部选区未与源件轮廓相交')
        left,top,bw,bh=cv2.boundingRect(coords)
        def near(id_):
            x,y,r,b=info[id_]['box']
            return r>=left and x<=left+bw and b>=top and y<=top+bh
        if targets is not None and (set(targets)-info.keys() or owner in targets or len(set(targets))!=len(targets)):
            raise ValueError('指定笔触应为与主体不同且已存在的源对象')
        eligible=[k for k in (list(targets) if targets is not None else info) if k!=owner and near(k)]
        if len(eligible)>MAX_NEIGHBORS:raise ValueError('邻近绘片超过 72 件，请缩小选区或显式指定候选')
        rows=[]
        for target in eligible:
            reason=native[target]['reason']
            if reason or info[target]['tag']!='path':
                rows.append({'target':target,'decision':'withheld','reason':reason or 'not-a-path'});continue
            row=inspect_ink(page,owner,target,info,solid,owner_area,band,region,view,use_drawn_region)
            if row:rows.append(row)
        rows.sort(key=lambda row:(-row.get('visibleEdgePixels',0),row['target']))
        return {'schema':1,'basis':'rest-svg-edge-and-native-removal','owner':owner,'sourceRevision':model['revision'],
                'sourceFingerprint':fp,'view':view,'pixelSize':[w,h],'explicitCandidates':targets,
                'polygon':polygon,'useDrawnRegion':use_drawn_region,'edgeRadius':EDGE_RADIUS,
                'thresholds':{'minimumSupport':MIN_SUPPORT,'alpha':ALPHA,'visible':VISIBLE,
                              'nearWhole':NEAR_WHOLE,'maxInkRadius':MAX_RADIUS,'minimumSharedFill':MIN_SHARED_FILL},'candidates':rows}


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('project',type=Path);p.add_argument('output',type=Path);p.add_argument('--owner',required=True)
    p.add_argument('--side',type=int,default=SIDE);p.add_argument('--polygon',type=json.loads)
    p.add_argument('--target',action='append');p.add_argument('--use-drawn-region',action='store_true')
    a=p.parse_args()
    if a.project.resolve()==a.output.resolve():p.error('测量结果需使用独立文件名')
    result=inspect(a.project,a.owner,side=a.side,polygon=a.polygon,targets=a.target,use_drawn_region=a.use_drawn_region)
    a.output.write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n',encoding='utf8',newline='\n')
    print(json.dumps({k:sum(v['decision']==k for v in result['candidates'])
                      for k in ['whole-candidate','surface-review','local-review','withheld']}))
