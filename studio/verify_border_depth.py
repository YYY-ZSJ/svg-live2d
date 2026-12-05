"""Score frozen local semantic relations, using the production depth observer without exposing annotation positions."""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
import tempfile

from observe import HERE
from review_study import write
from verify_material_orders import COHORT,prepare,score
from vision_border_depth import depth_model,measure_border_depth


def run(out,prepared=None):
    registry=json.loads((COHORT/'freeze.json').read_bytes())['cases'];out.mkdir(parents=True,exist_ok=True)
    model=depth_model();summary={}
    for case,entry in registry.items():
        with tempfile.TemporaryDirectory() as tmp:
            file=prepared/(case+'.json') if prepared else Path(tmp)/'drawing.json'
            source=COHORT/case/entry['original'];ref=COHORT/case/'reference.json'
            if hashlib.sha256(source.read_bytes()).hexdigest()!=entry['originalSha256']:raise ValueError('原图摘要无效')
            reference=json.loads(ref.read_bytes());side=max(reference['rasterSize'])
            if not prepared:prepare(file,source,side)
            data=json.loads(file.read_bytes());s=data['structure']
            if data['source']['sha256']!=entry['originalSha256'] or not s.get('animeReview') or any(p['status']=='confirmed' for p in s['parts']):
                raise ValueError('研究输入需要同一原画的自动双模型归属')
            alternatives={};proposed=measure_border_depth(file,side,expert=model,diagnostics=alternatives)
            if proposed['imageSha256']!=entry['rgbSha256'] or proposed['pixelSize']!=reference['rasterSize']:raise ValueError('画幅或像素不同')
        folder=out/case;folder.mkdir(exist_ok=True)
        base=json.loads((HERE/'examples/material-order-evidence/development'/case/'measurement.json').read_bytes())
        alternatives['directMaterialRemoval']=base['candidates']
        scores={key:score(regions,reference['relations']) for key,regions in alternatives.items()}
        summary[case]={k:v['counts'] for k,v in scores.items()}
        write(folder/'measurement.json',proposed);write(folder/'scores.json',scores);print(case,summary[case],flush=True)
    total={key:dict(sum((Counter(s[key]) for s in summary.values()),Counter())) for key in next(iter(summary.values()))}
    write(out/'summary.json',{'registration':'d33cc4a','cohort':'开发五作者','diskRadiusPx':14,'total':total,'authors':summary})
    print(total)


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('output',type=Path);p.add_argument('--prepared',type=Path)
    a=p.parse_args();run(a.output,a.prepared)
