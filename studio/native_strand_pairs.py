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
    links=[]
    for item in [*chosen,*alternatives]:
        (a,i),(b,j)=item['ends']
        bridge={**item,'ends':[[traces[a]['id'],i],[traces[b]['id'],j]],'cubic':list(map(to_root,item['cubic']))}
        link=hair_connection(traces[a]['surfaceCandidate'],traces[b]['surfaceCandidate'],bridge)
        links.append({**link,'nativePairScope':scope})
    return {'schema':1,'scope':scope,'basis':observation['basis'],'sourceRevision':observation['sourceRevision'],
            'sourceFingerprint':observation['sourceFingerprint'],'selection':observation['selection'],
            'foreground':observation['foreground'],'grid':grid,'maskPixels':int(mask.sum()),'thresholds':observation['thresholds'],
            'visible':traces,'withheld':observation['withheld'],'connections':links,
            'eligibleEnds':eligible,'endsWithDirections':directional,'maxGapPx':max_gap}


def analyze(project,output,foreground,side,view=None):
    query={'foreground':foreground,'endpoints':True,'pixelSize':side}
    if view is not None:query['view']=view
    with tempfile.TemporaryDirectory() as tmp:
        report=propose(measure(project,query,Path(tmp)/'source.json'))
    with output.open('x',encoding='utf8',newline='\n') as file:
        json.dump(report,file,ensure_ascii=False,indent=2);file.write('\n')
    return report


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('project',type=Path);parser.add_argument('output',type=Path)
    parser.add_argument('--foreground',required=True);parser.add_argument('--pixel-size',type=int,default=768)
    parser.add_argument('--view',nargs=4,type=float)
    args=parser.parse_args()
    report=analyze(args.project,args.output,args.foreground,args.pixel_size,args.view)
    print(len(report['visible']),'painted source strokes;',len(report['connections']),'candidate connections')
