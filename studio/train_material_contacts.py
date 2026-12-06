"""Retrain with previous public failures and compare identical author splits with and without visible border context."""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
import tempfile

import numpy as np
from import_svg import import_project
from observe import HERE
from train_material_fusion import L2,assemble,fit,metrics
from verify_structure import write
from vision_anime_assets import ANIME_CACHE
from vision_anime_refine_study import cases
from vision_capture import grab
from vision_material_fusion import ADJACENT_FEATURES,FEATURES,MATERIALS,scores
from vision_structure import Models,analyze,evidence


def development_cases(work):
    data=cases(work)
    prior=HERE/'examples/holdout/material-blind-5'
    reg=json.loads((prior/'freeze.json').read_bytes())
    models=Models(portrait=True,depth=False,offline=True)
    for name,row in reg['cases'].items():
        folder=prior/name;src=folder/row['original'];ref_path=folder/'reference.json'
        if hashlib.sha256(src.read_bytes()).hexdigest()!=row['originalSha256'] or hashlib.sha256(ref_path.read_bytes()).hexdigest()!=row['referenceSha256']:
            raise ValueError('既有开发样本来源已变化 '+name)
        ref=json.loads(ref_path.read_bytes());model=import_project(src);path=work/(name+'.json');write(path,model)
        rgb,codes,ids=grab(path,model['view'],max(ref['rasterSize']),offline=True)
        sha=hashlib.sha256(rgb.tobytes()).hexdigest()
        if sha!=row['rgbSha256']:raise ValueError('原画或相机与既有测试不一致 '+name)
        scene,arrays=analyze(rgb,models);natural=evidence(model,rgb,codes,ids,scene,arrays,'material-consensus')
        data[name]=model,ref,natural,None,path,rgb,codes,ids,sha
    return data


def fit_contacts(x,y,authors):
    weights=fit(x,y,authors)
    weights.update(schema=2,method='dual-parser-visible-border-v2',features=ADJACENT_FEATURES)
    for key in ('mean','scale','coefficients'):weights[key]=np.round(weights[key],12).tolist()
    return weights


def train(out,cache):
    out.mkdir(parents=True,exist_ok=True);cache.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as temp:
        work=Path(temp)
        x,y,a,rows,hashes=assemble(work,cache,data=development_cases(work),adjacent=True)
    statistics={}
    for name,points in rows.items():
        train=a!=name;test=a==name
        for key,columns,fitter in [('sameDataPaint',len(FEATURES),fit),('sharedBorder',len(ADJACENT_FEATURES),fit_contacts)]:
            weights=fitter(x[train,:columns],y[train],a[train]);pred=iter(scores(x[test,:columns],weights))
            for row in points:
                row[key]='unknown'
                if row['hasVisibleFeatures']:
                    p=next(pred)
                    if p.max()>=weights['minimumScore']:row[key]=MATERIALS[int(p.argmax())]
            assert next(pred,None) is None
        statistics[name]={k:metrics(points,k) for k in ('sameDataPaint','sharedBorder')}
    weights=fit_contacts(x,y,a)
    weights['training']={'policy':'equal author; labeled visible source paint only','rgbSha256':hashes,'pointCounts':dict(Counter(a.tolist())),'l2':L2}
    path=out/'material-fusion-adjacent-v2.json';write(path,weights)
    write(out/'development.json',{'rows':rows,'perAuthor':statistics,'weightsSha256':hashlib.sha256(path.read_bytes()).hexdigest(),
                                 'protocol':'post-hoc twelve-author leave-one-out; same inputs and threshold','humanOperationSeconds':None})
    print(json.dumps(statistics))


if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('out',type=Path);ap.add_argument('--cache',type=Path,default=ANIME_CACHE/'review-cache')
    opts=ap.parse_args();train(opts.out,opts.cache)
