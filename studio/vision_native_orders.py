"""Measure local front/back paint in the original SVG by hiding one source object at a time."""
import argparse
from collections import Counter,defaultdict
import hashlib
import json
import subprocess
from pathlib import Path

import cv2
import numpy as np
from observe import HERE
from vision_capture import BIT_MIDPOINT,MIN_BIT_MARGIN,pixels,source_page

SIDE=512
FRONTS=40
NEIGHBOURS=18
RADIUS=3
MIN_SUPPORT=4
MIN_AFTER=212
MIN_GAIN=192
PROBE=(HERE/'structure-native-probe.js').read_text('utf8')


def dominant_ids(page,h,w,known):
    code=np.zeros((h,w),np.uint32);certain=np.ones((h,w),bool)
    for shift in range(0,24,3):
        page.evaluate('s=>nativePaint.plane(s)',shift)
        image=pixels(page)
        certain&=np.all(np.abs(image.astype(np.float32)-BIT_MIDPOINT)>=MIN_BIT_MARGIN,axis=2)
        for ch in range(3):
            code|=(image[:,:,ch]>BIT_MIDPOINT).astype(np.uint32)<<(shift+ch)
    return np.where(certain&np.isin(code,list(known)),code,0)


def touching(codes):
    """Look across one solid edge or a one-pixel abstained antialias strip."""
    pairs=Counter()
    for axis in (codes,codes.T):
        for step in (1,2):
            a,b=axis[:,:-step],axis[:,step:]
            good=(a!=0)&(b!=0)&(a!=b)
            if step==2:good&=axis[:,1:-1]==0
            a,b=a[good],b[good]
            keys=(np.minimum(a,b).astype(np.uint64)<<24)|np.maximum(a,b)
            for key,count in zip(*np.unique(keys,return_counts=True)):
                pairs[(int(key)>>24,int(key)&0xffffff)]+=int(count)
    return pairs


def components(mask,view,w,h):
    """Exact support in raster coordinates; display bounds and samples are also in SVG rest units."""
    n,labels,stats,_=cv2.connectedComponentsWithStats(mask.astype('uint8'),connectivity=8)
    for label in range(1,n):
        x,y,width,height,area=map(int,stats[label])
        if area<MIN_SUPPORT:continue
        xx=view[2]/w; yy=view[3]/h
        box=labels[y:y+height,x:x+width]==label
        runs=[]
        for j,row in enumerate(box):
            transitions=np.diff(np.r_[False,row,False].astype('int8'))
            for left,right in zip(np.flatnonzero(transitions==1),np.flatnonzero(transitions==-1)):
                runs.append([int(j+y),int(left+x),int(right+x)])
        yield {'supportPixels':area,'runs':runs,
               'bounds':[view[0]+x*xx,view[1]+y*yy,view[0]+(x+width)*xx,view[1]+(y+height)*yy]}


def neighbor_band(codes,front,back):
    near=cv2.dilate((codes==back).astype('uint8'),cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(2*RADIUS+1,)*2))
    return (codes==front)&(near!=0)


def uncover_contributors(page,front,backs):
    page.evaluate('ids=>nativePaint.contributors(ids)',backs);base=pixels(page).astype(np.int16)
    page.evaluate('id=>nativePaint.hide(id)',front)
    try:opened=pixels(page).astype(np.int16)
    finally:page.evaluate('()=>nativePaint.hide(null)')
    return base,opened


def inspect_batch(page,codes,table,front,backs,view):
    names=[table[k]['id'] for k in backs];name=table[front]['id']
    base,opened=uncover_contributors(page,name,names)
    h,w=codes.shape
    for ch,back in enumerate(backs):
        band=neighbor_band(codes,front,back);signal=opened[:,:,ch];gain=signal-base[:,:,ch]
        strong=band&(signal>=MIN_AFTER)&(gain>=MIN_GAIN)
        blobs=list(components(strong,view,w,h))
        response='supported' if blobs else ('weak-or-mixed' if np.any(band&(gain>16)) else 'no-visible-underpaint')
        yield {'front':name,'behind':names[ch],'status':response,'boundaryPixels':int(band.sum()),
               'maxGain':int(gain[band].max(initial=0)),'regions':blobs}


def collect(page,codes,table,view,max_fronts,max_neighbors):
    contacts=touching(codes);neighbours=defaultdict(list)
    for (a,b),n in contacts.items():
        if n<MIN_SUPPORT:continue
        neighbours[a].append((b,n));neighbours[b].append((a,n))
    by_priority=sorted(neighbours,key=lambda k:(-sum(n for _,n in neighbours[k]),table[k]['id']))
    candidates=[];trials=[];unsupported=[]
    # Recolouring a blended or filtered object may change unrelated channels. Its affected
    # pixels need not remain inside its source bounding box, including with SVG markers.
    composition={v['reason'] for v in table.values()}&{'mix-blend-mode','source-filter','marker-instance'}
    global_reason='scene-uses-'+','.join(sorted(composition)) if composition else None
    for k in by_priority[:max_fronts]:
        near=sorted(neighbours[k],key=lambda t:(-t[1],table[t[0]]['id']))
        backs=[]
        for b,_ in near[:max_neighbors]:
            reason=global_reason or table[k]['reason'] or table[b]['reason']
            if reason:unsupported.append({'front':table[k]['id'],'behind':table[b]['id'],'reason':reason})
            else:backs.append(b)
        for start in range(0,len(backs),3):
            for trial in inspect_batch(page,codes,table,k,backs[start:start+3],view):
                blobs=trial.pop('regions')
                for blob in blobs:
                    token=json.dumps([trial['front'],trial['behind'],blob['runs']],separators=(',',':'),ensure_ascii=False).encode()
                    candidates.append({'id':'native/'+hashlib.sha256(token).hexdigest()[:24],'front':trial['front'],
                                       'behind':trial['behind'],'status':'candidate',**blob})
                trials.append({**trial,'regionCount':len(blobs)})
    budget={'eligibleFronts':len(by_priority),'measuredFrontBudget':max_fronts,'neighborBudget':max_neighbors,'sceneAbstention':global_reason,
            'untestedFronts':[table[k]['id'] for k in by_priority[max_fronts:]],
            'skippedDirectedNeighbours':sum(max(0,len(neighbours[k])-max_neighbors) for k in by_priority[:max_fronts])}
    visible=set(map(int,np.unique(codes)))-{0}
    budget['visiblePaintObjects']=len(visible)
    budget['unobservedPaintObjects']=[item['id'] for k,item in table.items() if k not in visible]
    return candidates,trials,unsupported,budget


def measure(project,side=SIDE,max_fronts=FRONTS,max_neighbors=NEIGHBOURS):
    if not 32<=side<=2048 or not 1<=max_fronts<=2048 or not 1<=max_neighbors<=256:raise ValueError('测量预算超出有效范围')
    model=json.loads(project.read_bytes());view=model['view']
    fp=json.loads(subprocess.check_output(['node',str(HERE/'cli.mjs'),'fingerprint',str(project)]))['sha256']
    with source_page(project,view,side,offline=True) as (page,w,h):
        original=pixels(page)
        table={n['code']:n for n in page.evaluate(PROBE)}
        codes=dominant_ids(page,h,w,table)
        candidates,trials,unsupported,budget=collect(page,codes,table,view,max_fronts,max_neighbors)
    return {'schema':1,'basis':'svg-rest-paint-removal','space':'svg-rest-user','view':view,'pixelSize':[w,h],
            'sourceFingerprint':fp,'sourceRevision':model['revision'],'imageSha256':hashlib.sha256(original.tobytes()).hexdigest(),
            'thresholds':{'radius':RADIUS,'minimumSupport':MIN_SUPPORT,'minimumBehind':MIN_AFTER,'minimumGain':MIN_GAIN},
            'budget':budget,'unsupported':unsupported,'trials':trials,'candidates':candidates}


def main():
    cmd=argparse.ArgumentParser(description=__doc__);cmd.add_argument('project',type=Path);cmd.add_argument('output',type=Path)
    cmd.add_argument('--side',type=int,default=SIDE);cmd.add_argument('--fronts',type=int,default=FRONTS)
    cmd.add_argument('--neighbors',type=int,default=NEIGHBOURS)
    mode=cmd.add_mutually_exclusive_group()
    mode.add_argument('--border-depth',action='store_true',help='用源绘序与双视图相对深度提出待确认的边界方向')
    mode.add_argument('--materials',action='store_true',help='使用当前材质归属，测量成组去层后的局部贡献变化');a=cmd.parse_args()
    if a.project.resolve()==a.output.resolve():cmd.error('请使用独立的测量输出文件名')
    if a.border_depth:
        from vision_border_depth import measure_border_depth
        result=measure_border_depth(a.project,a.side)
    elif a.materials:
        from vision_material_orders import measure_materials
        result=measure_materials(a.project,a.side)
    else:result=measure(a.project,a.side,a.fronts,a.neighbors)
    a.output.write_text(json.dumps(result,ensure_ascii=False,separators=(',',':')),encoding='utf8')
    print(json.dumps({'regions':len(result['candidates']),'directedPairs':len(result['trials']),'unsupported':len(result['unsupported'])}))


if __name__=='__main__':main()
