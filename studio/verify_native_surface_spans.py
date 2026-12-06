"""Score three supplied points against a preregistered artist's original paint, including disconnected same-ID regions."""
import argparse
import hashlib
import json
from pathlib import Path
import tempfile

import numpy as np
from native_surface_span import inspect
from observe import HERE
from rgb_strand_pairs import detect
from score_hair_continuations import write_json
from verify_rgb_ridges import capture_native,insert_disk,evidence_image

STUDY=HERE/'examples/continuation-evidence/manual-surface-span'


def grade_route(route,view,size,expected,disk,codes,ids):
    if not route:return None
    xy=np.rint((np.array(route['points'])-view[:2])*size/view[2:]-.5).astype(int)
    pixels=[xy[0]]
    for a,b in zip(xy,xy[1:]):
        steps=int(np.abs(b-a).max())
        pixels.extend(np.rint(np.linspace(a,b,steps+1)[1:]).astype(int))
    assert len(pixels)==route['samples']
    px,py=np.array(pixels).T
    target=next((k for k,v in ids.items() if v==expected),None)
    share=(codes[py,px]==target).mean() if target is not None else (codes[py,px]==0).mean()
    if disk is None:return {'samples':len(pixels),'intactSourceShare':float(share),'outsideOriginalFrontPixels':len(pixels)}
    x,y,r=disk
    # A raster pixel covers a square. Its nearest point to the continuous disk must be inside it.
    dx=np.maximum(0.,np.abs(px+.5-x)-.5);dy=np.maximum(0.,np.abs(py+.5-y)-.5)
    return {'samples':len(pixels),'intactSourceShare':float(share),'outsideOriginalFrontPixels':int(np.sum(dx**2+dy**2>r*r))}


def prepare(work,spec,disk,label):
    original=STUDY/'xox.svg';scene=original
    if disk:
        scene=work/(label+'.svg')
        insert_disk(original,scene,disk,spec['view'][2]/spec['pixels'][0])
    return scene


def points_for(spec,case):
    x,y,w,h=spec['view'];pw,ph=spec['pixels']
    front=case['disk'][:2] if case['disk'] else case['frontPx']
    return [[x+(px+.5)*w/pw,y+(py+.5)*h/ph] for px,py in [front,*case['endsPx']]]


def verify(output):
    output.mkdir(parents=True,exist_ok=True)
    spec=json.loads((STUDY/'protocol.json').read_bytes())['holdout']
    assert hashlib.sha256((STUDY/'xox.svg').read_bytes()).hexdigest()==spec['sha256']
    evidence={}
    with tempfile.TemporaryDirectory() as temp:
        work=Path(temp)
        _,intact,ids=capture_native(STUDY/'xox.svg',max(spec['pixels']),work,'original')
        for case in spec['cases']:
            label=case['id'];scene=prepare(work,spec,case['disk'],label)
            rgb,_,_=capture_native(scene,max(spec['pixels']),work,label)
            report=detect(rgb,method='contour-contacts')
            proposals=[p for f in report['fronts'] for p in f['accepted']]
            near=[]
            for p in proposals:
                ab=np.array(p['cubic'])[[0,3]];t=np.array(case['endsPx'])
                near.append(min(np.linalg.norm(ab-t,axis=1).max(),np.linalg.norm(ab-t[::-1],axis=1).max()))
            value=inspect(work/(label+'.json'),points_for(spec,case),max(spec['pixels']))
            grade=grade_route(value['nativePixelRoute'],spec['view'],np.array(spec['pixels']),case.get('expectedSource',case.get('sameSource')),case['disk'],intact,ids)
            passed=value['status']==case['expected']
            if case['expected']=='existing-paint':
                passed=bool(passed and value['target']==case['expectedSource'] and grade and grade['intactSourceShare']>=.95 and grade['outsideOriginalFrontPixels']==0)
            elif grade is not None:passed=False
            evidence[label]={'registered':case,'actual':value,'grading':grade,'passes':passed,'operatorInputPoints':3,
                'wholeRgbGeometry':{'accepted':len(proposals),'hitsBothRegisteredTapsWithin3px':any(d<=3 for d in near)}}
            print(label,value['status'],grade,passed,flush=True)
            if case['expected']=='existing-paint':evidence_image(rgb,report,output/(label+'-automatic.png'))
    write_json(output/'scores.json',{'sourceSha256':spec['sha256'],'allPassed':all(c['passes'] for c in evidence.values()),'cases':evidence})


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('output',type=Path);verify(p.parse_args().output.resolve())
