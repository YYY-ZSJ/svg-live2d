"""Find editable open strokes at one selected front, using the current native SVG and frozen pairing rule."""
import argparse
from dataclasses import dataclass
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
from hair_links import END_CLEARANCE_PX, MASK_SAMPLE_STEP_PX, TANGENT_SPAN, match_candidates, tangent
from hair_traces import Fragment
from authored_outline_pairs import MAX_CUBIC_ERROR_PX,contours_agree,curve_samples,outline_options,resolve_outlines


@dataclass
class NativeFragment(Fragment):
    brush: dict | None


def brush_cost(first,_a,second,_b):
    a,b=first.brush,second.brush
    if not a or not b:return 0
    if a['color']!=b['color'] or a['opacity']!=b['opacity']:return None
    if not np.isclose(a['width'],b['width'],rtol=1e-6,atol=0):return None
    return 0


def native_tangent(points,end):
    """Derivative of a quadratic fitted to the original endpoint arc."""
    seq=points[::-1] if end else points
    lengths=np.linalg.norm(np.diff(seq,axis=0),axis=1).cumsum()
    n=min(np.searchsorted(lengths,TANGENT_SPAN)+1,len(lengths))
    if n<3 or not lengths[n-1]:return tangent(points,end)
    t=lengths[:n,None]/lengths[n-1]
    basis=np.hstack([t,t*t])
    offsets=seq[0]-seq[1:n+1]
    coefficients,_,rank,_=np.linalg.lstsq(basis,offsets,rcond=None)
    derivative=coefficients[0]
    speed=np.linalg.norm(derivative)
    residual=np.linalg.norm(basis@coefficients-offsets,axis=1)
    if rank<2 or speed<1e-8 or residual.max()>MASK_SAMPLE_STEP_PX:return tangent(points,end)
    return derivative/speed


def native_bridges(fragments,mask,max_gap,guided):
    # Preserve the original alternatives for local review. Resolve assignments
    # again when a continuous solid brush contradicts an endpoint pairing.
    chosen,options,eligible,directional=match_candidates(fragments,mask,max_gap,single_interval=True)
    if not guided:return chosen,options,eligible,directional
    accepted,alternatives,_,directions=match_candidates(fragments,mask,max_gap,single_interval=True,paint_cost=brush_cost,direction=native_tangent)
    def pair(item):return tuple(map(tuple,item['ends']))
    selected={pair(row) for row in [*accepted,*alternatives]}
    for row in [*chosen,*options]:
        if pair(row) not in selected:alternatives.append({**row,'status':'alternative'})
    return accepted,alternatives,eligible,directions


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
        if row.get('brush'):traces[-1]['brush']=row['brush']
        fragments.append(NativeFragment(points,flags,colors,row.get('brush')))
    scan=observation.get('outlines')
    chosen,alternatives,eligible,directional=native_bridges(fragments,mask,max_gap,bool(scan))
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
    for r in reports:
        front=rows[r['foreground']]
        r['frontDiscovery']={'source':'whole-native-svg','maskSha256':front['maskHash'],
                             'equivalentPaint':front['equivalentPaint'],'supportingEnds':front['sourceEnds']}
    automatic=None
    if reports and not unmeasured and rank(reports[0])[1]:
        best=reports[0]
        def equivalent(r):
            # More guesses cannot by themselves resolve two masks supported by
            # exactly the same native endpoints (e.g. a hand and its skin).
            return rank(r)==rank(best) or ('outlineScan' in best and
                r['frontDiscovery']['supportingEnds']==best['frontDiscovery']['supportingEnds'])
        tied=[r for r in reports if equivalent(r)]
        if len(tied)==1:suggested=best['foreground']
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


def brief(report,output):
    """Return just enough to choose a foreground or open a binding page."""
    rows=report.get('reports',[report])
    choice=report.get('automatic',report)
    result={'report':str(output),'fronts':len(rows),'foreground':choice and choice['foreground'],
            'inferred':sum(c['hypothesis']=='inferred' for c in choice['connections']) if choice else 0,
            'next':'binding-brief','automaticSemanticHair':False}
    if not choice:
        result['candidates']=[[r['foreground'],len(r['connections'])] for r in rows[:8]]
    if report.get('unmeasuredCompetitors'):
        result['unmeasured']=len(report['unmeasuredCompetitors'])
    return result


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('project',type=Path);parser.add_argument('output',type=Path)
    group=parser.add_mutually_exclusive_group(required=True);group.add_argument('--foreground');group.add_argument('--whole',action='store_true')
    parser.add_argument('--pixel-size',type=int,default=768)
    parser.add_argument('--view',nargs=4,type=float)
    parser.add_argument('--authored-outlines',action='store_true',help='核对可见描边与原有填色边界')
    parser.add_argument('--brief',action='store_true',help='完整观测另存，仅打印绑定复核入口和数量')
    args=parser.parse_args()
    report=analyze(args.project,args.output,args.foreground,args.pixel_size,args.view,whole=args.whole,authored_outlines=args.authored_outlines)
    if args.brief:print(json.dumps(brief(report,args.output),ensure_ascii=False,separators=(',',':')))
    elif args.whole:print(len(report['reports']),'measured foregrounds;',report['suggestedForeground'])
    else:print(len(report['visible']),'painted source strokes;',len(report['connections']),'candidate connections')
