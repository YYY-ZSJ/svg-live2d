"""Post-hoc same-camera comparison of candidate material and local axis review on seven previously seen authors."""
import argparse
import copy
import hashlib
import json
from pathlib import Path
import tempfile
import zipfile

import numpy as np
from PIL import Image
from import_svg import import_project
from verify_cohort_motion import compare_motion,pick_candidate
from verify_structure import command,visible_scores,write
from vision_anime_benchmark import tally
from vision_anime_refine import optional_expert,review
from vision_anime_structure import HERE,SPEC,infer_files,visible_labels,proposal
from vision_capture import grab


def cases(root):
    five=HERE/'examples/holdout/cohort-5';two=HERE/'examples/holdout/anime-parser-2'
    previous=HERE/'structure-evidence/anime-see-through/cohort-5';out={}
    with zipfile.ZipFile(five/'first-pass/editable-projects.zip') as archived:
        for base,data in ((five,previous),(two,two/'first-pass')):
            for path in sorted(base.glob('*/reference.json')):
                name=path.parent.name;ref=json.loads(path.read_bytes())
                src=next(path.parent.glob('*.svg'));m=import_project(src);old=None
                if base==five:
                    saved=json.loads(archived.read(name+'/C.svgrig.json'));old=saved['structure'];m['source']=saved['source']
                old_run=json.loads((data/name/'result.json').read_bytes())
                file=root/(name+'.svgrig.json');write(file,m);rgb,codes,table=grab(file,m['view'],max(ref['rasterSize']),offline=True)
                rgb_sha=hashlib.sha256(rgb.tobytes()).hexdigest()
                if rgb_sha!=old_run['sourceRgbSha256']:raise ValueError('原评估 RGB 已变化 '+name)
                if not old:old,_=optional_expert(m,rgb,codes,table)
                if not old:raise ValueError('此对照需要缓存的独立材质模型')
                out[name]=(m,ref,old,old_run,file,rgb,codes,table,rgb_sha)
    return out


def raw_for(names,cache,work):
    paths={};jobs=[]
    for name,case in names.items():
        key=SPEC['weightSha256'][:16]+'-'+case[-1];path=cache/(key+'.npz');paths[name]=path
        if path.exists():
            with np.load(path) as a:
                if str(a['rgbSha256'])!=case[-1] or str(a['weightSha256'])!=SPEC['weightSha256']:raise ValueError('缓存来源不符 '+name)
            continue
        pic=work/(name+'.png');Image.fromarray(case[-4]).save(pic)
        jobs.append({'image':str(pic),'output':str(path)})
    if jobs:infer_files(jobs)
    return paths


def motion_request(id_,m,ref):
    x,y,w,h=m['view'];sw,sh=ref['rasterSize'];left,top,right,bottom=ref['motion']['roi']
    return {'id':id_,'region':[x+left*w/sw,y+top*h/sh,x+right*w/sw,y+bottom*h/sh],'direction':[0,1]}


def fixed_source_check(m,first,old,rgb,codes,table,ref,folder):
    """Hold source identity constant to separate upstream classification and default pivot errors."""
    action=ref['motion'];id_=action['referencePaintId']
    known=copy.deepcopy(first);p=next(p for p in known['parts'] if p['id']==id_)
    p.update(kind=action['kind'],status='candidate')
    request=motion_request(id_,m,ref)
    fixed=review(m,known,old,rgb,codes,table,expert='registered-natural-candidate',axis_request=request)
    result=fixed['animeReview']['axis'];axis=result['axis']
    piece=next(p for p in fixed['parts'] if p['id']==id_)
    if axis:piece['axis']=axis
    # The registered task already supplies a downward window. Test its midpoint without observing any painted pixels.
    window=copy.deepcopy(known);middle=next(p for p in window['parts'] if p['id']==id_)
    def vertical(bounds,basis):
        x,y,r,b=bounds;return {'root':[(x+r)/2,y],'tip':[(x+r)/2,b],'basis':basis}
    middle['axis']=vertical(request['region'],'window-only-center')
    default=p.get('axis') or vertical(p['bounds'],'extent-hypothesis')
    offset=np.array(m['view'][:2]);scale=np.array(ref['rasterSize'])/np.array(m['view'][2:])
    root=np.array(action['root']);tip=np.array(action['tip'])
    def errors(a):
        u=(np.array(a['root'])-offset)*scale;v=(np.array(a['tip'])-offset)*scale
        cosine=np.dot(v-u,tip-root)/(np.linalg.norm(v-u)*np.linalg.norm(tip-root))
        return {'rootPixels':float(np.linalg.norm(u-root)),'directionDegrees':float(np.degrees(np.arccos(np.clip(cosine,-1,1))))}
    folder.mkdir()
    playback=compare_motion(m,{'A':known,'B':known,'C':fixed,'D':window},ref,codes,table,folder,fixed_source=id_)
    return {'sourceSupplied':id_,'axisReview':result,'measuredAxisErrors':{k:errors(a) for k,a in
            [('A',default),('C',axis or default),('D',middle['axis'])]},'motion':playback}


def score_one(name,case,data,where,cache,*,fixed_motion=False):
    m,ref,old,old_run,file,rgb,codes,table,rgb_sha=case
    with np.load(data) as a:
        assert str(a['rgbSha256'])==rgb_sha and str(a['weightSha256'])==SPEC['weightSha256']
        fine,kind=visible_labels(a['logits']);timing={k:float(a[k]) for k in ('seconds','loadSeconds','verifySeconds')}
    if not old.get('sourceFingerprint'):
        import subprocess
        old['sourceFingerprint']=json.loads(subprocess.check_output(['node',str(HERE/'cli.mjs'),'fingerprint',str(file)]))['sha256']
    first=proposal(m,old['sourceFingerprint'],rgb,codes,table,fine,kind,timing)
    without=review(m,first,None,rgb,codes,table,expert='disabled')
    candidate=review(m,first,old,rgb,codes,table,expert='registered-natural-candidate')
    action=ref['motion'];target=pick_candidate(candidate,codes,table,action)
    if action['kind']=='hair' and target:
        req=motion_request(target,m,ref)
        candidate=review(m,first,old,rgb,codes,table,expert='registered-natural-candidate',axis_request=req)
    rows={k:visible_scores(s,codes,table,ref)['points'] for k,s in [('initial',first),('withoutExpert',without),('reviewed',candidate)]}
    if old_run and rows['initial']!=old_run['rows']['animeNative']:raise ValueError('原动漫参照逐点发生变化 '+name)
    if old_run is None:rows['naturalExpert']=visible_scores(old,codes,table,ref)['points']
    changed=[{'id':p['id'],**p['materialReview']} for p in candidate['parts'] if 'materialReview' in p]
    result={'sourceRgbSha256':rgb_sha,'methods':{k:tally(v) for k,v in rows.items()},'rows':rows,'reviewedParts':changed,
            'axis':candidate['animeReview']['axis'],'target':target,'humanOperationSeconds':None}
    posed=copy.deepcopy(candidate)
    if result['axis'] and result['axis']['axis']:
        next(p for p in posed['parts'] if p['id']==target)['axis']=result['axis']['axis']
    result['motion']=compare_motion(m,{'A':first,'B':first,'C':posed},ref,codes,table,where)
    if fixed_motion:
        confirmed=fixed_source_check(m,first,old,rgb,codes,table,ref,where/'given-source')
        if old_run is None:result['givenSource']=confirmed
        else:write(where/'given-source/result.json',confirmed)
    # Save the real input to the CLI/UI exercise locally; output evidence includes no model weights.
    saved=cache/(name+'-anime-input.svgrig.json');write(saved,m);command(saved,[{'op':'structure.import','value':first}])
    write(where/'result.json',result);return result


def run(out,cache,fixed_cases):
    out.mkdir(exist_ok=False,parents=True);cache.mkdir(exist_ok=True,parents=True)
    with tempfile.TemporaryDirectory() as folder:
        t=Path(folder);items=cases(t)
        if set(fixed_cases)-items.keys():raise ValueError('未登记的固定源件案例')
        raw=raw_for(items,cache,t);summary={}
        for name,case in items.items():
            local=out/name;local.mkdir();r=score_one(name,case,raw[name],local,cache,fixed_motion=name in fixed_cases)
            summary[name]={k:[v[y] for y in ('correct','wrong','abstained')] for k,v in r['methods'].items()}
            print(name,summary[name],flush=True)
    write(out/'summary.json',{'cohort':'seven previously seen authors, post-hoc','results':summary})


if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('output',type=Path);ap.add_argument('--cache',required=True,type=Path)
    ap.add_argument('--fixed-source',action='append',default=[],help='另比较已知源件的全件轴、可见截面与矩形中轴，可重复')
    args=ap.parse_args();run(args.output,args.cache,args.fixed_source)
