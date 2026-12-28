"""Blindly associate supplied visible strokes; open the independent hidden geometry only when scoring."""
import argparse
import hashlib
from itertools import combinations
import json
from pathlib import Path
import subprocess
import sys
import tempfile

import cv2
import numpy as np
from PIL import Image

from import_svg import import_project
from observe import HERE
from vision_evidence import hair_connection

sys.path.insert(0,str(HERE/'vision'))
from hair_links import END_CLEARANCE_PX,match_candidates,sample_cubic
from hair_traces import Fragment

CASE_DIR=HERE/'examples/continuation-evidence'


def write_json(path,value):
    path.write_text(json.dumps(value,indent=2,ensure_ascii=False)+'\n',encoding='utf8',newline='\n')


def nearest_ends(fragments,mask,maximum):
    distance=cv2.distanceTransform(np.uint8(~mask),cv2.DIST_L2,5)
    ends=[((i,j),p) for i,f in enumerate(fragments) for j,p in enumerate((f.points[0],f.points[-1]))
          if distance[tuple(p.astype(int)[::-1])]<=END_CLEARANCE_PX]
    scores=sorted((float(np.linalg.norm(p-q)),a,b) for ((a,p),(b,q)) in combinations(ends,2) if a[0]!=b[0])
    used=set();links=[]
    for gap,a,b in scores:
        if gap>maximum:break
        if gap>=3 and a not in used and b not in used:
            links.append({'ends':[list(a),list(b)],'gapPx':gap});used.update((a,b))
    return links


def infer(folder,protocol,*,single_interval=False,mask=None):
    records=json.loads((folder/'visible.json').read_bytes())
    if mask is None:mask=np.asarray(Image.open(folder/'occluder.png'))>=protocol['maskAlpha']
    if mask.shape!=tuple(reversed(protocol['pixels'])):raise ValueError('遮挡和可见端点须使用同一分析画幅')
    frags=[Fragment(np.array(f['pointsPx'],dtype=np.float32),(True,True),np.full((2,3),128.)) for f in records]
    ordered,alternatives,ends,options=match_candidates(frags,mask,protocol['maxGapPx'],single_interval=single_interval)
    return records,{'nearest':nearest_ends(frags,mask,protocol['maxGapPx']),'ordered':ordered,'alternatives':alternatives,
                    'eligibleEnds':ends,'endsWithDirectionalCandidate':options}


def identity(item):
    return tuple(sorted(tuple(x) for x in item['ends']))


def summarize(proposals,truth):
    predicted={identity(s) for s in proposals}
    positive=set(truth)
    return {'tp':len(predicted&positive),'fp':len(predicted-positive),'fn':len(positive-predicted)}


def hidden_error(proposal,truth):
    path=np.asarray(truth['hiddenPx'])
    prediction=sample_cubic(proposal['cubic'],np.linspace(0,1,max(32,len(path))))
    both=np.linalg.norm(prediction[:,None]-path[None,:],axis=2)
    nearest=np.r_[both.min(axis=0),both.min(axis=1)]
    return {'ends':proposal['ends'],'meanBidirectionalPx':float(nearest.mean()),'hausdorffPx':float(nearest.max())}


def score(proposals,reference):
    actual={identity(t):t for t in reference}
    ordered=proposals['ordered'];alternatives=proposals['alternatives']
    return {'truthCount':len(actual),'nearest':summarize(proposals['nearest'],actual),'ordered':summarize(ordered,actual),
            'orderedPlusAlternatives':summarize([*ordered,*alternatives],actual),
            'geometryOfCorrectPairs':[hidden_error(p,actual[identity(p)]) for p in [*ordered,*alternatives] if identity(p) in actual]}


def save_candidate(folder,out,records,predictions,protocol):
    m=import_project(folder/'visible.svg');x,y,w,h=protocol['view'];W,H=protocol['pixels']
    def to_view(p):return [round(x+p[0]*w/W,4),round(y+p[1]*h/H,4)]
    parts=[];visible=[]
    for r in records:
        id_=r['target'];points=np.float32(r['pointsPx']);outline=cv2.approxPolyDP(points,.45,False)[:,0,:].tolist()
        visible.append({'id':str(r['id']),'points':list(map(to_view,outline)),'surfaceCandidate':id_})
        parts.append({'id':id_,'targets':[id_],'kind':'hair','owner':None,'status':'confirmed','confidence':1,
                      'evidence':['given visible source strokes in this conditional experiment'],
                      'visible':{'targets':[id_],'source':'existing original SVG stroke'},
                      'completion':{'targets':[],'basis':'unknown'}})
    links=[];tracks={'visible':visible,'inferred':[],'alternatives':[]}
    for source,section in [('ordered','inferred'),('alternatives','alternatives')]:
        for p in predictions[source]:
            bridge={**p,'cubic':list(map(to_view,p['cubic']))}
            tracks[section].append(bridge)
            a,b=[records[i]['target'] for i,_ in p['ends']]
            links.append(hair_connection(a,b,bridge))
    fingerprint=json.loads(subprocess.check_output(['node',str(HERE/'cli.mjs'),'fingerprint','-'],input=json.dumps(m).encode()))['sha256']
    candidate={'schema':1,'method':"given-visible-strokes-and-occluder/"+predictions.get('rule','ordered-endpoints'),'space':'svg-rest-user',
        'sourceRevision':m['revision'],'sourceHash':m['source']['sha256'],'sourceFingerprint':fingerprint,
        'reference':{'view':m['view'],'pixelSize':[W,H]},'parts':parts,'hairTracks':tracks,'connections':links,'occlusion':[],
        'assumptions':['Supplied visible contours and occluder. Inferred hidden cubics carry no paint and require local review.']}
    data=out/'candidates.svgrig.json'
    cmd={'op':'structure.import','expectRevision':m['revision'],'value':candidate}
    with tempfile.TemporaryDirectory() as td:
        working=Path(td)/data.name;write_json(working,m)
        subprocess.run(['node',str(HERE/'cli.mjs'),'apply',str(working),'-'],input=json.dumps(cmd).encode(),stdout=subprocess.DEVNULL,check=True)
        data.write_bytes(working.read_bytes())
    return data


def evaluate(out):
    protocol=json.loads((CASE_DIR/'protocol.json').read_bytes());out.mkdir(parents=True,exist_ok=True)
    for name,digest in protocol['preparedSha256'].items():
        if hashlib.sha256((CASE_DIR/name).read_bytes()).hexdigest()!=digest:raise ValueError('输入与预登记不符 '+name)
    results={};keep=None
    for case in protocol['cases']:
        name=case['id'];folder=CASE_DIR/'prepared'/name
        records,predictions=infer(folder,protocol)
        stats=score(predictions,json.loads((folder/'hidden-reference.json').read_bytes()))
        results[name]={'visiblePieces':len(records),'predictions':predictions,'scores':stats,
                       'digests':{f.name:hashlib.sha256(f.read_bytes()).hexdigest() for f in sorted(folder.iterdir()) if f.is_file()}}
        if predictions['ordered'] or predictions['alternatives']:
            if keep is None or name=='hand-right':keep=(folder,records,predictions)
    totals={k:{m:sum(r['scores'][k][m] for r in results.values()) for m in ('tp','fp','fn')} for k in ('nearest','ordered','orderedPlusAlternatives')}
    write_json(out/'scores.json',{'protocol':protocol['experiment'],'coordinateSpace':'analysis pixels','cases':results,'total':totals})
    if keep:
        folder,rows,proposals=keep;save_candidate(folder,out,rows,proposals,protocol)
    print(json.dumps({'selected':keep[0].name if keep else None,'totals':totals},ensure_ascii=False))


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('out',type=Path);evaluate(p.parse_args().out)
