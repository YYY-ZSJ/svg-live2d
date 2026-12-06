"""Audit direct source transparency separately from already published semantic predictions."""
import argparse
import hashlib
import json
from pathlib import Path
import tempfile

from import_svg import import_project
from source_samples import sample
from verify_structure import write
from verify_structure_cohort import counts


def audit(case,registration,prior):
    src=case/registration['original'];source_sha=hashlib.sha256(src.read_bytes()).hexdigest()
    if source_sha!=registration['originalSha256'] or source_sha!=prior['sourceSha256']:
        raise ValueError('原稿与首次评测不一致')
    model=import_project(src);x,y,w,h=model['view'];rw,rh=registration['rasterSize']
    baseline=prior['rows']['native/currentA']
    points=[[x+(px+.5)*w/rw,y+(py+.5)*h/rh] for px,py in (r['xy'] for r in baseline)]
    with tempfile.TemporaryDirectory() as temp:
        project=Path(temp)/'source.json';write(project,model)
        observed=sample(project,points,max(rw,rh))
    assert observed['size']==[rw,rh]
    conditions={}
    methods=['currentA','fusionC']+(['adjacentC'] if 'native/adjacentC' in prior['rows'] else [])
    for key in methods:
        original=prior['rows']['native/'+key];combined=[];inferred=[];direct=[]
        for row,point in zip(original,observed['samples'],strict=True):
            assert row['xy']==point['pixel'] and row['target']==point['target']
            if point['state']=='source-empty':
                assert row['prediction']=='unknown'
                outcome={**row,'prediction':'background'};direct.append(outcome)
            else:
                outcome=row;inferred.append(outcome)
            combined.append(outcome)
        conditions[key]={'original':counts(original),'nonemptySemanticOnly':counts(inferred),
                         'transparentSourceOnly':counts(direct),'combined':counts(combined)}
    return {'sourceSha256':source_sha,'alphaSha256':observed['alphaSha256'],'rasterSize':observed['size'],
            'states':[{'xy':p['pixel'],'state':p['state'],'alpha':p['alpha'],'target':p['target']} for p in observed['samples']],
            'conditions':conditions}


if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('cohort',type=Path);ap.add_argument('out',type=Path);a=ap.parse_args()
    reg=json.loads((a.cohort/'freeze.json').read_bytes());reports={}
    for name,case in reg['cases'].items():
        prior=json.loads((a.cohort/'first-pass'/name/'result.json').read_bytes())
        reports[name]=audit(a.cohort/name,case,prior)
    means={}
    for method in next(iter(reports.values()))['conditions']:
        means[method]={}
        for subset in ('original','nonemptySemanticOnly','combined'):
            rows=[v['conditions'][method][subset] for v in reports.values()]
            means[method][subset]={k:sum(r[k]/r['points'] for r in rows)/len(rows) for k in ('correct','wrong','abstained')}
    write(a.out,{'protocol':'post-hoc native source coverage at previously registered pixel centres','authors':reports,'equalAuthorMean':means})
    print(json.dumps(means))
