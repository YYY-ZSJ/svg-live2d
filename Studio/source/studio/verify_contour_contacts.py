"""Measure contour contacts against the frozen RGB ridge baseline on three artists and uncut drawings."""
import argparse
import hashlib
import json
from pathlib import Path
import tempfile

import cv2
import numpy as np
from observe import HERE
from rgb_strand_pairs import detect
from score_hair_continuations import write_json
from score_rgb_ridges import assess,split_surfaces
from verify_rgb_ridges import capture,evidence_image,sources,insert_disk

STUDY=HERE/'examples/continuation-evidence/contour-contacts'


def independent(work):
    spec=json.loads((STUDY/'protocol.json').read_bytes())['independent']
    original=STUDY/'rygle.svg'
    assert hashlib.sha256(original.read_bytes()).hexdigest()==spec['sha256']
    side=max(spec['pixels'])
    rgb,owners=capture(original,side,work,'rygle-intact')
    assert list(rgb.shape[:2][::-1])==spec['pixels']
    gray=np.all(np.abs(rgb.astype(int)-153)<12,axis=2)
    yy,xx=np.indices(rgb.shape[:2])
    cases={'rygle-intact':('rygle',rgb,owners,np.zeros(gray.shape,bool),[],{})}
    for i,(cx,cy,radius) in enumerate(spec['disks']):
        name='rygle-'+str(i+1);scene=work/(name+'.svg')
        insert_disk(original,scene,[cx,cy,radius],spec['view'][2]/spec['pixels'][0])
        image,mapper=capture(scene,side,work,name)
        mask=(xx+.5-cx)**2+(yy+.5-cy)**2<=radius**2
        truth,splits=split_surfaces(gray,mask,list(map(tuple,spec['highlightBoxes'])))
        assert len(truth)==spec['expectedEligibleCounts'][i],(name,splits)
        cases[name]=('rygle',image,mapper,mask,truth,{'registeredComponentsAfterCut':splits})
    return cases


def test_cases(cases,out):
    result={}
    for name,(artist,rgb,mapper,mask,truth,meta) in cases.items():
        choices={}
        if mask.any():
            xy=np.unravel_index(np.argmax(cv2.distanceTransform(np.uint8(mask),cv2.DIST_L2,5)),mask.shape)[::-1]
            choices.update(givenMask={'given_mask':mask},givenPoint={'point':xy})
        choices['whole']={}
        conditions={}
        for method in ('ridges','contour-contacts'):
            for scope,args in choices.items():
                r=detect(rgb,method=method,**args)
                score=assess(r,truth,mask,mapper)
                score['otherVisibleRoute']=sum(p.get('otherVisibleRoute',False) for f in r['fronts'] for p in f['alternatives'])
                conditions[method+'/'+scope]=score
                if scope=='whole' and (artist=='rygle' or method=='contour-contacts'):
                    evidence_image(rgb,r,out/(name+'-'+method+'.png'))
        result[name]={'artist':artist,'registered':len(truth),'conditions':conditions,'rgbSha256':hashlib.sha256(rgb.tobytes()).hexdigest(),**meta}
        print(name,{m:[s['accepted'][k] for k in ['right','wrong','missing']] for m,s in conditions.items() if m.endswith('/whole')},flush=True)
    return result


def verify(out):
    out.mkdir(exist_ok=True,parents=True)
    with tempfile.TemporaryDirectory() as tmp:
        work=Path(tmp);cases=sources(work);cases.update(independent(work));results=test_cases(cases,out)
    totals={}
    for artist in ['JZA','FEN','rygle']:
        rows=[v for k,v in results.items() if v['artist']==artist and not k.endswith('intact')]
        totals[artist]={method:{k:sum(r['conditions'][method]['accepted'][k] for r in rows)
                        for k in ('right','wrong','missing')} for method in rows[0]['conditions']}
    write_json(out/'scores.json',{'cases':results,'total':totals})


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('out',type=Path);verify(parser.parse_args().out.resolve())
