"""Train a visible-material residual and replay leave-one-author-out on the seven development drawings."""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
import tempfile

import numpy as np
from review_study import write
from vision_anime_assets import ANIME_CACHE
from vision_anime_refine_study import cases,raw_for
from vision_anime_structure import proposal,visible_labels
from vision_material_fusion import FEATURES,MATERIALS,design,extract,ontology_prior,probabilities,scores

MIN_SCORE=.58
L2=.025


def fit(vectors,labels,authors):
    per_author=Counter(authors.tolist())
    weights=np.array([1/per_author[name] for name in authors])
    weights/=weights.sum()
    mean=np.average(vectors,axis=0,weights=weights)
    scale=np.sqrt(np.average((vectors-mean)**2,axis=0,weights=weights)).clip(.1,None)
    x=design(vectors,mean,scale);truth=np.eye(len(MATERIALS))[labels];prior=ontology_prior(vectors)
    coef=np.zeros((x.shape[1],len(MATERIALS)))
    step=1/(np.linalg.norm((x*weights[:,None]).T@x,2)/2+L2)
    for _ in range(400):
        gradient=x.T@((probabilities(x@coef+prior)-truth)*weights[:,None])
        gradient[1:]+=L2*coef[1:];coef-=step*gradient
    return {'schema':1,'method':'dual-parser-paint-residual-v1','features':FEATURES,'materials':MATERIALS,
            'mean':mean.tolist(),'scale':scale.tolist(),'coefficients':coef.tolist(),'minimumScore':MIN_SCORE}


def assemble(work,cache,*,data=None,adjacent=False):
    if data is None:data=cases(work)
    logits=raw_for(data,cache,work)
    features=[];labels=[];authors=[];rows={};hashes={}
    for name,(model,ref,natural,_,_,rgb,codes,ids,sha) in data.items():
        with np.load(logits[name]) as raw:fine,kind=visible_labels(raw['logits'])
        anime=proposal(model,natural.get('sourceFingerprint'),rgb,codes,ids,fine,kind,{})
        vectors=extract(model,anime,natural,rgb,codes,ids,adjacent=adjacent)
        upstream=[{p['id']:p['kind'] for p in s['parts']} for s in (natural,anime)]
        rows[name]=[];hashes[name]=sha
        for expected,points in ref['samples'].items():
            for x,y in points:
                part=ids.get(int(codes[y,x]));known=part in vectors
                rows[name].append({'xy':[x,y],'part':part,'reference':expected,'natural':upstream[0].get(part,'unknown'),
                                   'anime':upstream[1].get(part,'unknown'),'hasVisibleFeatures':known})
                if known:
                    features.append(vectors[part]);labels.append(MATERIALS.index(expected));authors.append(name)
    return np.asarray(features),np.array(labels),np.array(authors),rows,hashes


def metrics(rows,method):
    correct=sum(r[method]==r['reference'] for r in rows)
    unknown=sum(r[method]=='unknown' for r in rows)
    return {'correct':correct,'wrong':len(rows)-correct-unknown,'unknown':unknown}


def train(out,cache):
    out.mkdir(parents=True,exist_ok=True);cache.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as folder:x,y,a,rows,hashes=assemble(Path(folder),cache)
    statistics={}
    for name,points in rows.items():
        train_mask=a!=name;weights=fit(x[train_mask],y[train_mask],a[train_mask])
        pred=scores(x[a==name],weights);cursor=0
        for item in points:
            item['fusion']='unknown'
            if not item.pop('hasVisibleFeatures'):continue
            p=pred[cursor];cursor+=1
            if p.max()>=MIN_SCORE:item['fusion']=MATERIALS[int(p.argmax())]
        assert cursor==len(pred)
        statistics[name]={k:metrics(points,k) for k in ('natural','anime','fusion')}
    weights=fit(x,y,a)
    weights['training']={'policy':'equal author, registered labeled points, native paint observations only',
                         'rgbSha256':hashes,'pointCounts':dict(Counter(a.tolist())),'l2':L2}
    write(out/'material-fusion-v1.json',weights)
    write(out/'development.json',{'rows':rows,'perAuthor':statistics,'weightsSha256':hashlib.sha256((out/'material-fusion-v1.json').read_bytes()).hexdigest(),
        'protocol':'post-hoc development, leave one author out, no independent claim','humanOperationSeconds':None})
    print(json.dumps(statistics))


if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('out',type=Path);ap.add_argument('--cache',type=Path,default=ANIME_CACHE/'review-cache')
    args=ap.parse_args();train(args.out,args.cache)
