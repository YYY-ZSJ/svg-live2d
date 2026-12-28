"""Reproduce full-frame pigment/negative-space strand experiments and post-detection source-owner checks."""
import argparse
import hashlib
import json
from pathlib import Path
import tempfile
import xml.etree.ElementTree as ET

import cv2
import numpy as np
from PIL import Image, ImageDraw

from import_svg import import_project
from observe import HERE
from prepare_full_strand_scene import STUDY as JZA, SIDE
from rgb_strand_pairs import detect, observed_source
from color_ridges import marks,matching_paint,trace_at_front
from hair_links import END_CLEARANCE_PX,bridge_candidate,tangent
from rgb_strand_pairs import MAX_GAP_PX
from score_hair_continuations import write_json
from score_rgb_ridges import assess, fen_truth, jza_truth
from vision_anime_structure import infer_files, hair_geometry, visible_labels
from vision_capture import grab

STUDY = HERE/'examples/continuation-evidence/rgb-ridges'


def capture_native(scene, side, folder, name):
    model = import_project(scene); project = folder/(name+'.json')
    write_json(project, model)
    rgb, codes, ids = grab(project, model['view'], side, offline=True)
    Image.fromarray(rgb).save(folder/(name+'.png'))
    return rgb, codes, ids


def capture(scene, side, folder, name):
    rgb, codes, ids = capture_native(scene,side,folder,name)
    return rgb, lambda p: observed_source(p,codes,ids)


def insert_disk(original,scene,disk,scale):
    cx,cy,radius=disk
    root=ET.parse(original).getroot()
    ET.SubElement(root,'{http://www.w3.org/2000/svg}circle',{'id':'test-front','cx':str(cx*scale),'cy':str(cy*scale),
        'r':str(radius*scale),'fill':'#5b7f85'})
    scene.write_bytes(ET.tostring(root,encoding='utf-8',xml_declaration=True))


def sources(work):
    base = json.loads((JZA/'protocol.json').read_bytes())
    result = {}
    for name, v in json.loads((JZA/'full-scene/inputs.json').read_bytes()).items():
        path = JZA/'full-scene'/name
        for file, sha in v['files'].items():
            assert hashlib.sha256((path/file).read_bytes()).hexdigest() == sha
        rgb, mapper = capture(path/'scene.svg', SIDE, work, name)
        mask = np.asarray(Image.open(path/'screen-alpha.png')) >= base['maskAlpha']
        prepared = JZA/'prepared'/name
        truth = jza_truth(json.loads((prepared/'visible.json').read_bytes()),json.loads((prepared/'hidden-reference.json').read_bytes()),
                          base,v['layerToAnalysisPixels'])
        result[name] = ('JZA',rgb,mapper,mask,truth,{})
    for author, image, side in [('JZA',JZA/'manga-girl.svg',SIDE),('FEN',STUDY/'fen.svg',592)]:
        name = author+'-intact'
        rgb, mapper = capture(image, side, work, name)
        result[name] = (author,rgb,mapper,np.zeros(rgb.shape[:2],bool),[],{})
    record = json.loads((STUDY/'protocol.json').read_bytes())['independent']
    assert hashlib.sha256((STUDY/'fen.svg').read_bytes()).hexdigest() == record['sha256']
    intact=result['FEN-intact'][1]
    for i, v in enumerate(record['placements']):
        name = 'fen-'+str(i+1);cx,cy = v['centerPx'];radius=v['radiusPx']
        scene=work/(name+'.svg');insert_disk(STUDY/'fen.svg',scene,[cx,cy,radius],.5)
        rgb,mapper=capture(scene,592,work,name)
        yy,xx=np.indices(rgb.shape[:2]);mask=(xx+.5-cx)**2+(yy+.5-cy)**2<=radius**2
        truth,splits=fen_truth(intact,mask)
        result[name]=('FEN',rgb,mapper,mask,truth,{'registeredComponentsAfterCut':splits})
    return result


def baseline(rgb, logits):
    with np.load(logits) as n:
        assert str(n['rgbSha256'])==hashlib.sha256(rgb.tobytes()).hexdigest()
        _, material=visible_labels(n['logits'])
    h,w=rgb.shape[:2]
    tracks=hair_geometry(rgb,material,[0,0,w,h],'single-interval-wide')
    by={int(t['id']):t['points'] for t in tracks['visible']}
    def geometry(c):
        return {**c,'pieces':[{'points':by[i],'end':e} for i,e in c['ends']]}
    return {'fronts':[{'accepted':list(map(geometry,tracks['inferred'])),'alternatives':list(map(geometry,tracks['alternatives']))}]}


def evidence_image(rgb, report, output):
    picture=Image.fromarray(rgb);d=ImageDraw.Draw(picture)
    for front in report['fronts']:
        for p in front['accepted']:
            path=np.array(p['cubic']);t=np.linspace(0,1,48)[:,None]
            bridge=(1-t)**3*path[0]+3*t*(1-t)**2*path[1]+3*t*t*(1-t)*path[2]+t**3*path[3]
            d.line([tuple(q) for q in bridge],fill='#ed6825',width=2)
            for piece in p['pieces']:
                d.line(list(map(tuple,piece['points'])),fill='#467bdc',width=2)
    picture.thumbnail((576,500));picture.save(output)


def diagnose(output):
    """Post-hoc bottleneck check; the true mask and registered sides are diagnostic inputs here only."""
    result={}
    with tempfile.TemporaryDirectory() as tmp:
        for name,(_,rgb,_,mask,truth,_) in sources(Path(tmp)).items():
            if not truth:continue
            distance=cv2.distanceTransform(np.uint8(~mask),cv2.DIST_L2,5)
            traces=trace_at_front(rgb,marks(rgb),mask)
            ends=[(i,e,f.points[-1 if e else 0]) for i,f in enumerate(traces) for e in (0,1) if f.open_ends[e]]
            ends=[(i,e,p) for i,e,p in ends if distance[tuple(np.rint(p).astype(int)[::-1])]<=END_CLEARANCE_PX]
            _,_,w,h=cv2.boundingRect(np.uint8(mask));gap=min(MAX_GAP_PX,np.hypot(w,h)+2*END_CLEARANCE_PX)
            rows=[]
            for t in truth:
                near=[[z for z in ends if np.min(np.linalg.norm(z[2]-s,axis=1))<=3.] for s in t['sides']]
                passing=[]
                for a,e,p in near[0]:
                    for b,k,q in near[1]:
                        if a==b:continue
                        fa,fb=traces[a],traces[b]
                        pair=bridge_candidate((p,tangent(fa.points,e),fa.colors[e]),(q,tangent(fb.points,k),fb.colors[k]),
                                              mask,gap,True)
                        if pair:passing.append(matching_paint(fa,e,fb,k) is not None)
                rows.append({'registered':t['id'],'eligibleNearEachSide':list(map(len,near)),
                             'directionAndIntervalCandidates':len(passing),'alsoSamePaint':sum(passing)})
            result[name]={'allEligibleEnds':len(ends),'targets':rows}
    write_json(output/'given-mask-diagnosis.json',result)


def verify(output):
    output.mkdir(parents=True,exist_ok=True);result={'cases':{},'total':{}}
    with tempfile.TemporaryDirectory() as tmp:
        work=Path(tmp);cases=sources(work)
        infer_files([{'image':str(work/(k+'.png')),'output':str(work/(k+'.npz'))} for k in cases])
        for name,(author,rgb,owners,mask,truth,meta) in cases.items():
            modes={'old19':baseline(rgb,work/(name+'.npz')),'whole':detect(rgb)}
            if mask.any():
                xy=np.unravel_index(np.argmax(cv2.distanceTransform(np.uint8(mask),cv2.DIST_L2,5)),mask.shape)[::-1]
                modes.update(givenMask=detect(rgb,given_mask=mask),givenPoint=detect(rgb,point=xy))
                meta['oraclePointPx']=[int(v) for v in xy]
            entry={**meta,'author':author,'size':list(rgb.shape[:2][::-1]),'registered':len(truth),'rgbSha256':hashlib.sha256(rgb.tobytes()).hexdigest(),
                   'conditions':{m:{**{k:v for k,v in r.items() if k!='fronts'},**assess(r,truth,mask,owners)} for m,r in modes.items()}}
            result['cases'][name]=entry;evidence_image(rgb,modes['whole'],output/(name+'.png'))
            print(name,{m:[v['accepted'][k] for k in ('right','wrong','missing')] for m,v in entry['conditions'].items()},flush=True)
        for label in ['JZA','FEN']:
            rows=[v for k,v in result['cases'].items() if v['author']==label and not k.endswith('intact')]
            result['total'][label]={m:{k:sum(r['conditions'][m]['accepted'][k] for r in rows) for k in ('right','wrong','missing')}
                                    for m in rows[0]['conditions']}
    write_json(output/'scores.json',result)


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('output',type=Path)
    parser.add_argument('--diagnose-only',action='store_true');args=parser.parse_args()
    output=args.output.resolve();output.mkdir(parents=True,exist_ok=True)
    (diagnose if args.diagnose_only else verify)(output)
