"""Score registered static and bilateral ownership separately from any optional reviewed paint stack."""
import argparse
from collections import Counter,defaultdict
import hashlib
import json
from pathlib import Path
import tempfile

import numpy as np
from import_svg import import_project
from verify_structure import command,write
from vision_footwear import Models,capture_registered,review


def point_score(p,part,xy):
    r=(part or {}).get('footwearReview',{});paired=r.get('bilateral',{})
    material=r.get('decision','other' if p['source'] is None and p['rgb']==[255,255,255] else 'unknown')
    side=r.get('sideHypothesis');paired_side=None
    for region in paired.get('regions',[]):
        x,y,u,v=region['box']
        if x<=xy[0]<u and y<=xy[1]<v:paired_side=region['side']
    answer=side or paired_side
    def score(value,expected):return 'abstained' if value in ('unknown',None) else 'correct' if value==expected else 'wrong'
    kind_score='unscored' if p['label']=='ambiguousCuff' else score(material,'shoe' if p['label']=='shoe' else 'other')
    return {**p,'part':(part or {}).get('id'),'material':material,'kindScore':kind_score,
            'wholeSourceSide':side,'pairedSide':paired_side,'sideScore':score(answer,p['side']) if p.get('side') else 'unscored',
            'reason':r.get('reason'),'sideReason':paired.get('reason') or r.get('sideReason')}


def part_for_leaf(model,parts):
    by_target={id:part for part in parts for id in part['targets']};leaf={}
    def walk(node,owner):
        if not isinstance(node,list):return
        id=node[1].get('id');owner=by_target.get(id,owner)
        if id and owner:leaf[id]=owner
        for child in node[2:]:walk(child,owner)
    walk(model['source']['svg'],None);return leaf


def registered(case):
    if (case/'points.json').is_file():return json.loads((case/'points.json').read_bytes())
    old=json.loads((case/'reference.json').read_bytes())
    return {'imageSize':old['rasterSize'],'sourceSha256':hashlib.sha256((case/'source.svg').read_bytes()).hexdigest(),
            'rgbSha256':old['rgbSha256'],'bilateralSources':[],
            'points':[{'xy':p['xy'],'rgb':p['rgb'],'label':p['label'],'source':p['sourceId']} for p in old['samples']]}


def audit(case,models,extra):
    src=case/'source.svg';ref={**registered(case),**extra};m=import_project(src)
    if hashlib.sha256(src.read_bytes()).hexdigest()!=ref['sourceSha256']:raise ValueError('源文件摘要变化')
    with tempfile.TemporaryDirectory() as work:
        project=Path(work)/'project.json';write(project,m);command(project,[{'op':'structure.analyze'}]);m=json.loads(project.read_bytes())
        rgb,codes,table,captures=capture_registered(project,m['view'],max(ref['imageSize']),ref['rgbSha256'])
        result=review(m,rgb,codes,table,models)
    leaves=part_for_leaf(m,result['parts']);scale=np.asarray(m['view'][2:])/np.array(codes.shape[::-1]);origin=np.asarray(m['view'][:2]);rows=[]
    for p in ref['points']:
        x,y=p['xy'];id=table.get(int(codes[y,x]))
        if id!=p['source'] or rgb[y,x].tolist()!=p['rgb']:raise ValueError('登记点的可见 ID/画色变化 '+str(p))
        rows.append(point_score(p,leaves.get(id),origin+np.array([x,y])*scale))
    pairs={p['id']:p['footwearReview']['bilateral'] for p in result['parts'] if 'bilateral' in p.get('footwearReview',{})}
    accepted={id:p for id,p in pairs.items() if p['status']=='candidate'}
    expected=set(ref['bilateralSources']);detected=set(accepted);counts=defaultdict(Counter);sides=Counter()
    for row in rows:
        counts[row['label']][row['kindScore']]+=1
        if row['sideScore']!='unscored':sides[row['sideScore']]+=1
    axes={}
    for id,pair in accepted.items():
        axes[id]={}
        for r in pair['regions']:
            ref_pt=ref.get('ankles',{}).get(r['side']);pt=(np.array(r['root'])-origin)/scale
            axes[id][r['side']]={'predictedPixel':pt.tolist(),'referencePixel':ref_pt,
                'pixelError':float(np.linalg.norm(pt-ref_pt)) if ref_pt and id in expected else None}
    return {'sample':case.name,'captures':captures,'settings':result['footwearReview'],'classificationByLabel':counts,'sideAtShoePoints':sides,
            'pairedSources':{'expected':sorted(expected),'matched':sorted(expected&detected),'missed':sorted(expected-detected),'unexpected':sorted(detected-expected)},
            'axes':axes,'pairProposals':pairs,'points':rows,'materialSourceVotes':{id:p['footwearReview'] for id,p in leaves.items() if 'footwearReview' in p},
            'humanOperationSeconds':None}


def run(protocol,out):
    out.mkdir(parents=True,exist_ok=True);configuration=json.loads(protocol.read_bytes());models=Models(offline=True);summary={}
    for name in configuration['cases']:
        case=(protocol.parent/name).resolve();r=audit(case,models,configuration.get('supplement',{}).get(case.name,{}));write(out/(case.name+'.json'),r)
        summary[case.name]={k:r[k] for k in ('classificationByLabel','sideAtShoePoints','pairedSources','axes')}
    write(out/'summary.json',summary)


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('protocol',type=Path);p.add_argument('output',type=Path)
    args=p.parse_args();run(args.protocol,args.output)
