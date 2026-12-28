"""Compare original anime, single-view ATR, and paired-view footwear decisions on fixed source pixels."""
import argparse
from collections import Counter
import copy
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile
from time import perf_counter

import numpy as np
from PIL import Image
from import_svg import import_project
from verify_cohort_motion import compare_motion
from verify_structure import write
from vision_anime_assets import HERE, SPEC
from vision_anime_holdout import digest
from vision_anime_refine import review as limb_review
from vision_anime_structure import infer_files, proposal, visible_labels, PARTS
from vision_capture import grab
from vision_footwear import MAX_NONSHOE_MEAN, MIN_DOMINANT_SHARE, MIN_VIEW_CONSENSUS, Models, review
from vision_structure import CACHE,analyze,evidence

BASE = HERE/'examples/holdout/footwear-context'
DEV = HERE/'examples/holdout/material-axis-2'


def original_decision(part):
    if part['kind']=='unknown':
        return 'unknown'
    obs = part['observations']
    if part.get('materialReview',{}).get('proposed')=='accessory':
        return 'shoe'
    if obs.get('resolvedLabelVotes',{}).get('footwear',0)>=MIN_DOMINANT_SHARE*max(1,obs['pixels']):
        return 'shoe'
    return 'other'


def single_view(p):
    a = p['views']['original']
    if a['shoe']>=MIN_VIEW_CONSENSUS and a['dominantShare']>=MIN_DOMINANT_SHARE:
        return 'shoe'
    return 'other' if a['shoe']<=MAX_NONSHOE_MEAN else 'unknown'


def collect(rows):
    out = {}
    for method in ('prior','originalAtr','context'):
        by_label = {}
        for r in rows:
            k = r['label']
            count = by_label.setdefault(k,Counter())
            decision = r[method]
            key = ('unscored' if k=='ambiguousCuff' else 'abstained' if decision=='unknown'
                   else 'correct' if (decision=='shoe')==(k=='shoe') else 'wrong')
            count[key]+=1
        out[method] = {k:dict(v) for k,v in by_label.items()}
    return out


def points_for(case, development):
    source = json.loads((case/'reference.json').read_bytes())
    if development:
        source['samples'] = [{'xy':xy,'label':{'accessory':'shoe','background':'empty'}.get(k,k)}
                             for k,points in source['samples'].items() for xy in points]
        source['motion'] = None
    return source


def audition(case, work, out, rgb, ids, codes, model, ref, logits, models, elapsed):
    with np.load(logits) as raw:
        if str(raw['rgbSha256'])!=ref['rgbSha256'] or str(raw['weightSha256'])!=SPEC['weightSha256']:
            raise ValueError('动漫权重或原画面缓存不同')
        logits = raw['logits']
        fine, labels = visible_labels(logits)
        timings = {k:float(raw[k]) for k in ('seconds','loadSeconds','verifySeconds')}
    model_path = work/(case.name+'.json')
    fp = json.loads(subprocess.check_output(['node',str(HERE/'cli.mjs'),'fingerprint',str(model_path)]))['sha256']
    anime = proposal(model,fp,rgb,codes,ids,fine,labels,timings)
    scene, arrays = analyze(rgb,models)
    expert = evidence(model,rgb,codes,ids,scene,arrays,'material-consensus')
    prior = limb_review(model,anime,expert,rgb,codes,ids,expert='offline/natural-material-consensus')
    now = review({**model,'structure':prior},rgb,codes,ids,models)
    previous = {p['id']:p for p in prior['parts']}
    by_id = {p['id']:p for p in now['parts']}
    rows = []
    for point in ref['samples']:
        x,y = point['xy']
        name = ids.get(int(codes[y,x]))
        if 'sourceId' in point and (point['sourceId']!=name or point['rgb']!=rgb[y,x].tolist()):
            raise ValueError('固定的源 ID 或画色变化 '+str(point))
        p = by_id.get(name,{}).get('footwearReview')
        unpainted = 'other' if name is None and (rgb[y,x]==255).all() else 'unknown'
        v = logits[:,y,x].astype(float)
        rank = np.argsort(-v,kind='stable')
        rows.append({'xy':[x,y],'label':point['label'],'sourceId':name,
                     'prior':original_decision(previous[name]) if p else unpainted,
                     'originalAtr':single_view(p) if p else unpainted,
                     'context':p['decision'] if p else unpainted,'sideHypothesis':p['sideHypothesis'] if p else None,
                     'animeTop':[[PARTS[i],round(v[i],3)] for i in rank[:3]],
                     'animeFootwearLogit':round(v[PARTS.index('footwear')],3),
                     'animeFootwearRank':int(np.where(rank==PARTS.index('footwear'))[0][0]+1)})
    out.mkdir()
    inspected = sorted({r['sourceId'] for r in rows if r['sourceId']})
    objects = {i:{'anime':previous[i]['observations'],'priorMaterial':previous[i]['kind'],
                  'naturalPrior':next(p['observations'] for p in expert['parts'] if p['id']==i),
                  'review':by_id[i].get('footwearReview')} for i in inspected}
    result = {'sourceRgbSha256':ref['rgbSha256'],'points':rows,'sources':objects,'counts':collect(rows),
              'settings':now['footwearReview'],'humanOperationSeconds':None,
              'seconds':{'capture':elapsed,'originalAnimeInference':timings['seconds'],'footwearReview':now['footwearReview']['seconds']}}
    if ref['motion']:
        # The published playback targets one paint and uses the same prescribed region in all three conditions.
        a,c = copy.deepcopy(prior),copy.deepcopy(now)
        for obj in a['parts']:
            if original_decision(obj)!='shoe':
                obj['kind']='unknown'
        for obj in c['parts']:
            candidate = obj.get('footwearReview',{})
            axis = next((x for x in obj.get('anchorCandidates',[]) if x.get('basis')=='predicted-foot-ankle'),None)
            if candidate.get('decision')=='shoe' and axis:
                obj['axis']=axis
            else:
                obj['kind']='unknown'
        result['motion'] = compare_motion(model,{'A':a,'B':prior,'C':c},ref,codes,ids,out)
    write(out/'result.json',result)
    return result['counts']


def run(out, cache, development):
    root = DEV if development else BASE
    if not development:
        locked = json.loads((BASE/'freeze.json').read_bytes())
        for program,expected in locked['programsSha256LF'].items():
            if digest(HERE/program,True)!=expected:
                raise ValueError('请从预登记版本运行 '+program)
        if locked['animeWeightSha256']!=SPEC['weightSha256']:
            raise ValueError('动漫权重版本不符')
        for name,expected in locked['expertWeightsSha256'].items():
            if digest(CACHE/name)!=expected:
                raise ValueError('登记权重摘要改变 '+name)
        for name,record in locked['cases'].items():
            for file,expected in record['sha256'].items():
                if digest(BASE/name/file,file.endswith('.json'))!=expected:
                    raise ValueError('登记输入变更 '+name+'/'+file)
    out.mkdir(parents=True,exist_ok=False)
    cache.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as directory:
        work = Path(directory)
        pending, cases = [],[]
        for text in sorted(root.glob('*/reference.json')):
            src=text.parent
            model = import_project(src/'source.svg')
            p = work/(src.name+'.json')
            write(p,model)
            ref = points_for(src,development)
            start = perf_counter()
            rgb,codes,ids = grab(p,model['view'],max(ref['rasterSize']),offline=True)
            elapsed = perf_counter()-start
            sha = hashlib.sha256(rgb.tobytes()).hexdigest()
            if sha!=ref['rgbSha256']:
                raise ValueError('预登记原画镜头改变 '+src.name)
            path = cache/(SPEC['weightSha256'][:16]+'-'+sha+'.npz')
            if not path.exists():
                pic = work/(src.name+'.png')
                Image.fromarray(rgb).save(pic)
                pending.append({'image':str(pic),'output':str(path)})
            cases.append((src,rgb,ids,codes,model,ref,path,elapsed))
        if pending:
            infer_files(pending)
        models = Models(portrait=True,offline=True)
        counts = {}
        for src,rgb,ids,codes,model,ref,raw,elapsed in cases:
            counts[src.name] = audition(src,work,out/src.name,rgb,ids,codes,model,ref,raw,models,elapsed)
            print(src.name,counts[src.name]['context'],flush=True)
        write(out/'summary.json',{'previouslySeen':development,'results':counts})


if __name__=='__main__':
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('out',type=Path)
    ap.add_argument('--cache',type=Path,required=True)
    ap.add_argument('--development',action='store_true')
    args = ap.parse_args()
    run(args.out,args.cache,args.development)
