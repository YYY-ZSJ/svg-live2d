"""Locate the internal artist-painted line and translucent highlight in screen pixels over each registered pose."""
import argparse
import json
from pathlib import Path
import tempfile
from xml.etree import ElementTree as ET

import numpy as np
from playwright.sync_api import sync_playwright
from hair_fork_fixture import AREA,prepare
from hair_fork_metrics import bound,premul,sample
from observe import browser_for
from test_curve_sheet_coverage import hide_layers
from test_hair_fork_authored import capture,native,runtime_page


def crossings(x,alpha,level,sign):
    which=np.flatnonzero(((alpha[:-1]<level)&(alpha[1:]>=level)) if sign>0 else ((alpha[:-1]>level)&(alpha[1:]<=level)))
    return x[which]+(x[which+1]-x[which])*(level-alpha[which])/(alpha[which+1]-alpha[which])


def anchors(spec,cfg,ref,maps):
    view=cfg['view'];scale=spec['displaySide']/view[2];sub=spec['subpixelsPerPixel']
    x=np.arange(view[0]+2/scale,view[0]+view[2]-2/scale,1/(scale*sub));sites=[]
    for name,rows in cfg['anchors'].items():
        mesh=maps[name]
        for y in sorted({p[1] for p in rows}):
            series=sample(ref,np.column_stack([x,np.full_like(x,y)]),view)[:,3]
            for level in spec['alphaLevels']:
                for sign in (1,-1):
                    for px in crossings(x,series,level,sign):
                        p=np.array([px,y]);slope=sample(ref,np.array([p-[.5/scale,0],p+[.5/scale,0]]),view)[:,3]
                        if sign*(slope[1]-slope[0])<spec['minimumSlopePerDisplayPixel']:continue
                        try:weights=bound(mesh,[p])
                        except ValueError:continue
                        sites.append((name,weights[0],p,level,sign))
    return sites


def displacement(image,maps,sites,cfg,spec,shift):
    scale=spec['displaySide']/cfg['view'][2];radius=spec['searchRadiusDisplayPx'];steps=np.arange(-radius,radius+1e-6,1/spec['subpixelsPerPixel'])
    offsets=[];ambiguous=0;missing=[]
    for i,(name,(triangle,w),p,level,sign) in enumerate(sites):
        mapping=maps[name];source=np.asarray(mapping['source'])[triangle];posed=np.asarray(mapping['svg'])[triangle]
        mat=np.linalg.solve(np.column_stack([source,np.ones(3)]),posed)
        axis=mat[0]/np.linalg.norm(mat[0]);point=w@posed
        probes=point[None,:]+steps[:,None]*axis/scale-[shift/scale,0]
        alpha=sample(image,probes,cfg['view'])[:,3];hits=crossings(steps,alpha,level,sign)
        if hits.size==0:missing.append(i);continue
        if hits.size>1:ambiguous+=1
        offsets.append(float(np.min(np.abs(hits))))
    return offsets,missing,ambiguous


def evaluate_ink(work,browser,spec,id_):
    cfg,m,file,full=prepare(work,'sheet')
    ids={p for paths in cfg['material'].values() for p in paths}-{id_}
    tree=ET.parse(full)
    for n in tree.iter():
        if n.get('id') in ids:n.set('display','none')
    tree.write(full,encoding='utf8',xml_declaration=True);hide_layers(m['source']['svg'],ids)
    file.write_text(json.dumps(m),encoding='utf8')
    ref=premul(native(browser,full,spec['truthSide']));pg,_=runtime_page(browser,work,file,m,spec['displaySide'])
    def frame(t):return pg.evaluate('t=>frame(t).maps',t),premul(capture(pg))
    try:return score_positions(spec,cfg,id_,ref,pg.evaluate('frame(0).maps'),frame)
    finally:pg.close()


def score_positions(spec,cfg,id_,ref,rest,frame):
    sites=anchors(spec,cfg,ref,rest)
    if not sites:
        return {'id':id_,'uniqueAnchors':0,'attempted':0,'located':0,'restMaxAlpha':float(ref[:,:,3].max()),
                           'passedTwoPx':None,'reason':'登记裁切内没有可测的源画材质边'}
    values=[];wrong=[];miss=[];wrong_miss=[];amb=0
    for i in range(spec['frames']):
        maps,observed=frame(i/spec['fps'])
        distances,absent,n=displacement(observed,maps,sites,cfg,spec,0)
        values.extend(distances);amb+=n;miss.extend([i,j] for j in absent)
        if i in (0,12,36):
            distances,absent,_=displacement(observed,maps,sites,cfg,spec,5)
            wrong.extend(distances);wrong_miss.extend([i,j] for j in absent)
    return {'id':id_,'anchors':[{'branch':s[0],'point':s[2].tolist(),'alpha':s[3],'sign':s[4]} for s in sites],
        'uniqueAnchors':len(sites),'attempted':len(sites)*spec['frames'],'located':len(values),'missing':miss,'nonuniqueCrossings':amb,
        'p95Px':float(np.percentile(values,95)) if values else None,'maxPx':max(values,default=None),
        'passedTwoPx':len(miss)==0 and bool(values) and max(values)<=spec['thresholdDisplayPx'],
        'shiftedControl':{'frames':[0,12,36],'shiftPx':5,'maxPx':max(wrong,default=None),'misses':wrong_miss,
             'rejected':bool(wrong_miss) or max(wrong,default=0)>spec['thresholdDisplayPx']}}


def run(output):
    spec=json.loads((AREA/'delivery/ink-position-protocol.json').read_bytes());results=[]
    with tempfile.TemporaryDirectory() as td,sync_playwright() as api,browser_for(api) as b:
        for k in spec['strokes']:
            work=Path(td)/k;work.mkdir();row=evaluate_ink(work,b,spec,k);results.append(row)
            print(k,{a:row.get(a) for a in ('attempted','located','p95Px','maxPx','passedTwoPx')},flush=True)
    output.parent.mkdir(parents=True,exist_ok=True);output.write_text(json.dumps({'registration':'c4d4ac6','results':results},indent=2)+'\n',encoding='utf8',newline='\n')
    return all(r['passedTwoPx'] is True and r['shiftedControl']['rejected'] for r in results)


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('output',type=Path);raise SystemExit(0 if run(p.parse_args().output) else 1)
