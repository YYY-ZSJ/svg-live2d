"""Local semantic coverage from the rendered SVG with one hypothesized material temporarily removed."""
from collections import defaultdict
import hashlib
import json
import subprocess

import cv2
import numpy as np
from observe import HERE
from vision_capture import pixels,source_page
from vision_native_orders import MIN_AFTER,MIN_GAIN,MIN_SUPPORT,PROBE,RADIUS,components,dominant_ids

BASIS='svg-rest-material-removal'


def coverage(page,groups,names):
    coverage_by_kind={}
    for start in range(0,len(names),3):
        batch=names[start:start+3]
        page.evaluate('a=>nativePaint.contributors(a)',[groups[k] for k in batch])
        planes=pixels(page)
        for ch,k in enumerate(batch):coverage_by_kind[k]=planes[:,:,ch].copy()
    return coverage_by_kind


def source_neighbors(region,codes,by_code,owners,front,back,kernel):
    rows=region['runs'];x=min(r[1] for r in rows);y=rows[0][0]
    xmax=max(r[2] for r in rows);ymax=rows[-1][0]+1
    h,w=codes.shape;l=max(0,x-RADIUS);t=max(0,y-RADIUS)
    source=codes[t:min(h,ymax+RADIUS),l:min(w,xmax+RADIUS)]
    mask=np.zeros(source.shape,np.uint8)
    for row,left,right in rows:mask[row-t,left-l:right-l]=1
    def known(active,kind):
        ids=[by_code.get(int(code)) for code in np.unique(source[active])]
        return sorted(i for i in ids if owners.get(i)==kind)
    return {'frontSources':known(mask>0,front),'visibleNeighbors':known(cv2.dilate(mask,kernel)>0,back)}


def scan(page,items,claims,view,w,h,diagnostics=None):
    by_code={r['code']:r['id'] for r in items}
    owners={i:kind for i,kind,_ in claims}
    causes=sorted({r['reason'] for r in items if r['reason'] in ('mix-blend-mode','source-filter','marker-instance')})
    skipped=[{'target':r['id'],'reason':r['reason']} for r in items if r['reason'] and r['id'] in owners]
    groups=defaultdict(list)
    for r in items:
        if not r['reason'] and r['id'] in owners:groups[owners[r['id']]].append(r['id'])
    names=sorted(groups);candidates=[];trials=[]
    budget={'groups':{k:len(v) for k,v in groups.items()},'sourceObjects':len(items),
            'sceneAbstention':','.join(causes) or None}
    if causes or len(names)<2:return candidates,trials,skipped,budget
    codes=dominant_ids(page,h,w,by_code)
    base=coverage(page,groups,names)
    kernel=cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(2*RADIUS+1,)*2)
    if diagnostics is not None:diagnostics.update(base=base,bands={},gains={})
    nearby={k:cv2.dilate((base[k]>=MIN_AFTER).astype('uint8'),kernel)>0 for k in names}
    for front in names:
        behind=[k for k in names if k!=front and np.any((base[front]>=MIN_AFTER)&nearby[k])]
        if not behind:continue
        page.evaluate('ids=>nativePaint.hide(ids)',groups[front])
        try:opened=coverage(page,groups,behind)
        finally:page.evaluate('()=>nativePaint.hide(null)')
        for back in behind:
            band=(base[front]>=MIN_AFTER)&nearby[back]
            gain=opened[back].astype('int16')-base[back]
            if diagnostics is not None:
                diagnostics['bands'][front,back]=band;diagnostics['gains'][front,back]=gain
            evidence=band&(gain>=MIN_GAIN)&(opened[back]>=MIN_AFTER)
            regions=list(components(evidence,view,w,h))
            for reg in regions:
                key=json.dumps([front,back,reg['runs']],separators=(',',':')).encode()
                reg.update(id='surface/'+hashlib.sha256(key).hexdigest()[:24],front=front,behind=back,status='candidate',
                           **source_neighbors(reg,codes,by_code,owners,front,back,kernel))
            candidates.extend(regions)
            trials.append({'front':front,'behind':back,'boundaryPixels':int(band.sum()),'regions':len(regions),
                           'maxGain':int(gain[band].max(initial=0))})
    return candidates,trials,skipped,budget


def measure_materials(project,side=512,*,diagnostics=None):
    if not 32<=side<=2048:raise ValueError('采样长边须在 32 到 2048 之间')
    model=json.loads(project.read_bytes());view=model['view']
    state=json.loads(subprocess.check_output(['node',str(HERE/'cli.mjs'),'material-input',str(project)]))
    if not state['owners']:raise ValueError('请先取得当前原图的可见部件归属，或局部确认至少两种材质')
    if len({row[1] for row in state['owners']})<2:raise ValueError('局部遮挡需要两种不同的可见材质归属')
    with source_page(project,view,side,offline=True) as (page,w,h):
        original=pixels(page);items=page.evaluate(PROBE)
        if diagnostics is not None:diagnostics['original']=original
        regions,trials,skipped,budget=scan(page,items,state['owners'],view,w,h,diagnostics)
    return {'schema':1,'basis':BASIS,'space':'svg-rest-user','view':view,'pixelSize':[w,h],
            'imageSha256':hashlib.sha256(original.tobytes()).hexdigest(),**state,'candidates':regions,
            'unsupported':skipped,'budget':budget,'trials':trials,
            'thresholds':{'radius':RADIUS,'minimumSupport':MIN_SUPPORT,'minimumBehind':MIN_AFTER,'minimumGain':MIN_GAIN}}
