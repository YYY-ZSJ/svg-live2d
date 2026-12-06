"""Find editable open strokes at one selected front, using the current native SVG and frozen pairing rule."""
import argparse
import hashlib
import json
from pathlib import Path
import sys
import tempfile

import numpy as np

from observe import HERE
from source_stroke import measure
from vision_evidence import hair_connection

sys.path.insert(0,str(HERE/'vision'))
from hair_links import END_CLEARANCE_PX, match_candidates
from hair_traces import Fragment
from authored_outline_pairs import MAX_CUBIC_ERROR_PX,contours_agree,curve_samples,outline_options,resolve_outlines


def propose(observation):
    grid=observation['grid']
    shape=(grid['h'],grid['w'])
    mask=np.zeros(shape[0]*shape[1],dtype=bool)
    for start,length in observation['maskRuns']:
        mask[start:start+length]=True
    mask=mask.reshape(shape)
    ys,xs=np.where(mask)
    diagonal=float(np.hypot(np.ptp(xs)+1,np.ptp(ys)+1)) if len(xs) else 0.
    max_gap=min(192.,diagonal+2*END_CLEARANCE_PX)
    origin=np.array([grid['x'],grid['y']])
    scope=hashlib.sha256(json.dumps([observation['foreground'],grid],sort_keys=True).encode()).hexdigest()[:24]
    def to_root(point):
        return np.round(origin+np.array(point)*grid['step'],6).tolist()

    traces=[];fragments=[]
    for row in observation['traces']:
        points=(np.array(row['points'])-origin)/grid['step']
        ends=row['ends']
        flags=tuple(end is not None for end in ends)
        colors=np.array([end['paint'] if end else [0,0,0] for end in ends],dtype=float)
        traces.append({'id':f'native/{scope}/{row["target"]}','surfaceCandidate':row['target'],
                       'points':row['points'],'endpointPaint':ends,'localToRoot':row['localToRoot']})
        fragments.append(Fragment(points,flags,colors))
    chosen,alternatives,eligible,directional=match_candidates(fragments,mask,max_gap,single_interval=True)
    scan=observation.get('outlines')
    if scan:
        options=outline_options(scan['rows'],observation['traces'],origin,grid['step'],mask,max_gap)
        chosen,alternatives=resolve_outlines(chosen,alternatives,options)
    links=[]
    for item in [*chosen,*alternatives]:
        (a,i),(b,j)=item['ends']
        bridge={**item,'ends':[[traces[a]['id'],i],[traces[b]['id'],j]],'cubic':list(map(to_root,item['cubic']))}
        link=hair_connection(traces[a]['surfaceCandidate'],traces[b]['surfaceCandidate'],bridge)
        if item.get('outlines'):
            link.update(outlineWitnesses=item['outlines'],evidence='visible ink follows an existing painted outline on both sides; the hidden stroke itself is inferred')
        if item.get('outlinePath'):
            link['outlinePath']=list(map(to_root,item['outlinePath']))
            link['outlinePath'][0],link['outlinePath'][-1]=link['cubic'][0],link['cubic'][-1]
            signature=json.dumps([link['id'],link['outlinePath']],separators=(',',':')).encode()
            link['id']='hair/'+hashlib.sha256(signature).hexdigest()[:24]
        links.append({**link,'nativePairScope':scope})
    return {'schema':1,'scope':scope,'basis':observation['basis'],'sourceRevision':observation['sourceRevision'],
            'sourceFingerprint':observation['sourceFingerprint'],'selection':observation['selection'],
            'foreground':observation['foreground'],'grid':grid,'maskPixels':int(mask.sum()),'thresholds':observation['thresholds'],
            'visible':traces,'withheld':observation['withheld'],'connections':links,
            'eligibleEnds':eligible,'endsWithDirections':directional,'maxGapPx':max_gap,
            **({'outlineScan':{'sources':sorted({r['source'] for r in scan['rows']}),'withheld':scan['withheld']}} if scan else {})}


def propose_whole(observation):
    reports=[propose(row) for row in observation['observations']]
    rows={r['foreground']:r for r in observation['rankedFronts']}
    def rank(r):
        accepted=sum(c['hypothesis']=='inferred' for c in r['connections'])
        supported=sum(bool(c.get('outlineWitnesses')) and c['hypothesis']=='inferred' for c in r['connections'])
        return supported,accepted,r['endsWithDirections'],rows[r['foreground']]['distinctStrokes']
    reports.sort(key=rank,reverse=True)
    unmeasured=[f['foreground'] for f in observation['rankedFronts'] if f['foreground'] not in observation['inspectedFronts']
                and (not reports or len(f['sourceEnds'])//2>=(rank(reports[0])[0] or rank(reports[0])[1]))]
    suggested=None
    if reports and not unmeasured and rank(reports[0])[1] and (len(reports)==1 or rank(reports[0])!=rank(reports[1])):
        suggested=reports[0]['foreground']
    for r in reports:
        front=rows[r['foreground']]
        r['frontDiscovery']={'source':'whole-native-svg','maskSha256':front['maskHash'],
                             'equivalentPaint':front['equivalentPaint'],'supportingEnds':front['sourceEnds']}
    automatic=None
    if reports and not unmeasured and rank(reports[0])[1]:
        tied=[r for r in reports if rank(r)==rank(reports[0])]
        def identity(c):return tuple(sorted(zip([c['part'],c['owner']],[x[1] for x in c['ends']])))
        accepted=[{identity(c):c for c in r['connections'] if c['hypothesis']=='inferred'} for r in tied]
        shared=set.intersection(*(set(a) for a in accepted))
        for pair in shared.copy():
            links=[a[pair] for a in accepted]
            if len(links)>1 and any(c.get('outlineWitnesses') for c in links):
                step=reports[0]['grid']['step']
                curves=[curve_samples(c['cubic'],c.get('outlinePath'),step/2) for c in links]
                if not all(contours_agree(curves[0],v,MAX_CUBIC_ERROR_PX*step) for v in curves[1:]):shared.remove(pair)
        if shared:
            representative=tied[0];hypotheses=[r['foreground'] for r in tied]
            automatic={**representative,'connections':[{**c,'possibleForegrounds':hypotheses} for c in representative['connections']
                         if c['hypothesis']=='inferred' and identity(c) in shared],
                       'frontDiscovery':{**representative['frontDiscovery'],'possibleForegrounds':hypotheses,
                                         'representativeOnly':len(tied)>1}}
    base={k:v for k,v in observation.items() if k!='observations'}
    return {**base,'reports':reports,'automatic':automatic,'unmeasuredCompetitors':unmeasured,
            'suggestedForeground':suggested,'automaticSemanticHair':False}


def analyze(project,output,foreground,side,view=None,*,whole=False,authored_outlines=False):
    query={'discoverForegrounds':True,'pixelSize':side} if whole else {'foreground':foreground,'endpoints':True,'pixelSize':side}
    if view is not None:query['view']=view
    if authored_outlines:query['authoredOutlines']=True
    with tempfile.TemporaryDirectory() as tmp:
        observed=measure(project,query,Path(tmp)/'source.json')
        report=propose_whole(observed) if whole else propose(observed)
    with output.open('x',encoding='utf8',newline='\n') as file:
        json.dump(report,file,ensure_ascii=False,indent=2);file.write('\n')
    return report


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('project',type=Path);parser.add_argument('output',type=Path)
    group=parser.add_mutually_exclusive_group(required=True);group.add_argument('--foreground');group.add_argument('--whole',action='store_true')
    parser.add_argument('--pixel-size',type=int,default=768)
    parser.add_argument('--view',nargs=4,type=float)
    parser.add_argument('--authored-outlines',action='store_true',help='核对可见描边与原有填色边界')
    args=parser.parse_args()
    report=analyze(args.project,args.output,args.foreground,args.pixel_size,args.view,whole=args.whole,authored_outlines=args.authored_outlines)
    if args.whole:print(len(report['reports']),'measured foregrounds;',report['suggestedForeground'])
    else:print(len(report['visible']),'painted source strokes;',len(report['connections']),'candidate connections')
