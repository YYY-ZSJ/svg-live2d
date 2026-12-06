"""Compare geometry, two-sided semantic review and strict hair support on the same registered complete drawings."""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
import tempfile

import cv2
import numpy as np
from observe import HERE
from rgb_strand_pairs import detect, observed_source
from ridge_semantics import read_material, rank_contacts, require_both_hair
from score_hair_continuations import write_json
from score_rgb_ridges import assess
from verify_contour_contacts import independent as rygle_cases
from verify_rgb_ridges import capture, capture_native, evidence_image, insert_disk, sources
from vision_anime_structure import infer_files

STUDY=HERE/'examples/continuation-evidence/semantic-contacts'


def references(codes, ids, sources, mask):
    truth=[]
    for code,id_ in ids.items():
        if id_ not in sources:continue
        _,labels,areas,_=cv2.connectedComponentsWithStats(np.uint8(codes==code))
        for component in range(1,len(areas)):
            whole=labels==component
            if areas[component,cv2.CC_STAT_AREA]<30 or not np.any(whole&mask):continue
            _,split,stats,_=cv2.connectedComponentsWithStats(np.uint8(whole&~mask))
            keep=[i for i in range(1,len(stats)) if stats[i,cv2.CC_STAT_AREA]>=12]
            if len(keep)==2:
                truth.append({'id':id_+'/'+str(component),'sources':None,
                              'sides':[np.column_stack(np.where(split==i)[::-1]) for i in keep]})
    return truth


def new_artist(work):
    spec=json.loads((STUDY/'protocol.json').read_bytes())['independent']
    original=STUDY/'schoolgirl.svg';side=max(spec['pixels'])
    assert hashlib.sha256(original.read_bytes()).hexdigest()==spec['sha256']
    rgb,codes,ids=capture_native(original,side,work,'adam-intact')
    h,w=rgb.shape[:2];assert [w,h]==spec['pixels']
    yy,xx=np.indices((h,w));scale=spec['svgView'][3]/h
    mapper=lambda points:observed_source(points,codes,ids)
    cases={'adam-intact':('adam_lowe',rgb,mapper,np.zeros((h,w),bool),[],{})}
    for i,(x,y,r) in enumerate(spec['disks']):
        name='adam-'+str(i+1);scene=work/(name+'.svg')
        insert_disk(original,scene,[x,y,r],scale);raster,mapper=capture(scene,side,work,name)
        mask=(xx+.5-x)**2+(yy+.5-y)**2<=r*r
        truth=references(codes,ids,spec['hairSources'],mask)
        assert len(truth)==spec['expectedEligibleCounts'][i],(name,truth)
        cases[name]=('adam_lowe',raster,mapper,mask,truth,{'registeredSourceComponents':[t['id'] for t in truth]})
    return cases


def policies(raw,material):
    ranked=rank_contacts(raw,material)
    return {'geometry':raw,'defer-competing':ranked,'supported-only':require_both_hair(ranked)}


def score_case(name,data,material,out):
    artist,rgb,mapper,mask,truth,meta=data
    choices={'whole':{}}
    if mask.any():
        xy=np.unravel_index(np.argmax(cv2.distanceTransform(np.uint8(mask),cv2.DIST_L2,5)),mask.shape)[::-1]
        choices.update(givenPoint={'point':xy},givenMask={'given_mask':mask})
    row={'artist':artist,'registered':len(truth),'conditions':{},'rgbSha256':hashlib.sha256(rgb.tobytes()).hexdigest(),**meta}
    for scope,opts in choices.items():
        raw=detect(rgb,method='contour-contacts',**opts)
        for method,report in policies(raw,material).items():
            scored=assess(report,truth,mask,mapper)
            if method!='geometry':
                accepted=[p for f in report['fronts'] for p in f['accepted']]
                scored['semanticVotes']=dict(Counter(p['semanticEvidence']['status'] for p in accepted))
                scored['competingDemotions']=sum(1 for f in report['fronts'] for p in f['alternatives'] if p.get('demotedByVisibleMaterial'))
            row['conditions'][method+'/'+scope]=scored
            if scope=='whole' and method=='defer-competing':evidence_image(rgb,report,out/(name+'.png'))
    return row


def full_camera_gates(results):
    gates={}
    for artist in sorted({r['artist'] for r in results.values()}):
        rows=[r for r in results.values() if r['artist']==artist]
        gates[artist]={}
        for method in ('geometry','defer-competing','supported-only'):
            scores=[r['conditions'][method+'/whole']['accepted'] for r in rows]
            hits,wrong,missing=(sum(s[k] for s in scores) for k in ('right','wrong','missing'))
            recall=hits/(hits+missing);wrong_share=wrong/(hits+wrong) if hits+wrong else None
            gates[artist][method]={'includingIntactControls':True,'right':hits,'wrong':wrong,'missing':missing,
                'recall':round(recall,5),'wrongAmongAccepted':round(wrong_share,5) if wrong_share is not None else None,
                'passes':recall>=.8 and wrong_share is not None and wrong_share<=.08}
    return gates


def verify(out,cache,development=False):
    out.mkdir(exist_ok=True,parents=True)
    with tempfile.TemporaryDirectory() as folder:
        work=Path(folder);cache=cache or work;cache.mkdir(parents=True,exist_ok=True)
        cases=sources(work);cases.update(rygle_cases(work))
        if not development:cases.update(new_artist(work))
        logs={k:cache/(hashlib.sha256(row[1].tobytes()).hexdigest()+'.npz') for k,row in cases.items()}
        jobs=[{'image':str(work/(k+'.png')),'output':str(dst)} for k,dst in logs.items() if not dst.exists()]
        if jobs:infer_files(jobs)
        results={}
        for name,data in cases.items():
            row=score_case(name,data,read_material(logs[name],data[1]),out);results[name]=row
            print(name,{m:[s['accepted'][k] for k in ('right','wrong','missing')] for m,s in row['conditions'].items() if m.endswith('/whole')},flush=True)
    totals={}
    for artist in sorted({r['artist'] for r in results.values()}):
        rows=[r for name,r in results.items() if r['artist']==artist and not name.endswith('intact')]
        totals[artist]={method:{k:sum(r['conditions'][method]['accepted'][k] for r in rows)
                        for k in ('right','wrong','missing')} for method in rows[0]['conditions']}
    write_json(out/'scores.json',{'cases':results,'total':totals,'fullCameraGates':full_camera_gates(results)})


if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('output',type=Path)
    ap.add_argument('--logit-cache',type=Path);ap.add_argument('--development-only',action='store_true')
    args=ap.parse_args();verify(args.output.resolve(),args.logit_cache,args.development_only)
