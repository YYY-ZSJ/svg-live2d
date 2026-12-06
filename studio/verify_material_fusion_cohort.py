"""Run the frozen visible-material model on a registered five-author cohort without passing labels to inference."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile

import numpy as np
from PIL import Image
from import_svg import import_project
from observe import HERE
from verify_cohort_motion import compare_motion
from verify_structure import visible_scores,write
from verify_structure_cohort import code_sha,corrected,counts,junction_scores,labels_only,sha
from vision_anime_refine import review
from vision_anime_structure import SPEC,infer_files,proposal,visible_labels
from vision_capture import grab
from vision_material_fusion import ADJACENT_WEIGHTS,WEIGHTS
from vision_structure import Models,analyze,evidence
from vision_vectorize import vectorize


def identity(project):
    return json.loads(subprocess.check_output(['node',str(HERE/'cli.mjs'),'fingerprint',str(project)]))['sha256']


def predictions(model,rgb,codes,ids,scene,arrays,fine,kinds,fp,adjacent):
    independent=evidence(model,rgb,codes,ids,scene,arrays,'material-consensus')
    initial=proposal(model,fp,rgb,codes,ids,fine,kinds,{})
    options={'expert':'same-RGB-natural-material-consensus'}
    result={'natural':independent,'anime':initial,
            'currentA':review(model,initial,independent,rgb,codes,ids,**options),
            'fusionC':review(model,initial,independent,rgb,codes,ids,fusion=True,**options)}
    if adjacent:result['adjacentC']=review(model,initial,independent,rgb,codes,ids,fusion='adjacent',**options)
    return result


def evaluate(case,reg,out,models,motion,*,adjacent=False):
    ref_path=case/'reference.json';src=case/reg['original'];ref=json.loads(ref_path.read_bytes())
    assert sha(src)==reg['originalSha256']==ref['sourceSha256'] and sha(ref_path)==reg['referenceSha256']
    out.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as folder:
        work=Path(folder);model=import_project(src);project=work/'source.json';write(project,model)
        rgb,codes,ids=grab(project,model['view'],max(ref['rasterSize']),offline=True)
        digest=hashlib.sha256(rgb.tobytes()).hexdigest()
        if digest!=reg['rgbSha256'] or list(rgb.shape[1::-1])!=ref['rasterSize']:raise ValueError('冻结的原图像素或相机有变化')
        image=work/'original.png';raw=work/'scores.npz';Image.fromarray(rgb).save(image)
        infer_files([{'image':str(image),'output':str(raw)}])
        with np.load(raw) as cache:
            assert str(cache['rgbSha256'])==digest and str(cache['weightSha256'])==SPEC['weightSha256']
            fine,kinds=visible_labels(cache['logits'])
        scene,arrays=analyze(rgb,models)
        results={};rows={}
        def collect(key,structure,coverage,table):
            entries=visible_scores(structure,coverage,table,ref)['points']
            rows[key]=entries;results[key]=counts(entries)
        # Model inputs stop at image, source identity and registered camera. Reference
        # samples, motion and four review points are used only after the predictions.
        collect('sourceLabels',labels_only(model),codes,ids)
        fp=identity(project);native=predictions(model,rgb,codes,ids,scene,arrays,fine,kinds,fp,adjacent)
        for name,s in native.items():collect('native/'+name,s,codes,ids)
        anonymous={k:'paint-'+str(i) for i,k in enumerate(ids)}
        blind={**model,'source':{'sha256':model['source']['sha256'],'svg':['svg',{},*(['path',{'id':v}] for v in anonymous.values())]}}
        anon=predictions(blind,rgb,codes,anonymous,scene,arrays,fine,kinds,None,adjacent)
        for name,s in anon.items():collect('anonymous/'+name,s,codes,anonymous)
        for name in native:
            assert [q['prediction'] for q in rows['native/'+name]]==[q['prediction'] for q in rows['anonymous/'+name]]
        raster,regions,rt=vectorize(image,rgb,np.where(kinds>0,fine,255).astype(np.uint8),kinds)
        rebuilt=predictions(raster,rgb,regions,rt,scene,arrays,fine,kinds,None,adjacent)
        for name,s in rebuilt.items():collect('rgb/'+name,s,regions,rt)
        record={'sourceSha256':sha(src),'rgbSha256':digest,'referenceSha256':sha(ref_path),'counts':results,'rows':rows,
                'anonymousNameInvariance':True,'nativeObjects':len(ids),'reconstructedRegions':len(rt),
                'junctions':junction_scores(scene,ref),'weightsSha256':sha(WEIGHTS),'humanCorrectionSeconds':None,'completeHumanBaseline':None}
        if not 0<=len(ref['seeds'])<=4:raise ValueError('局部确认次数不符合固定规约')
        selected='adjacentC' if adjacent else 'fusionC';baseline='fusionC' if adjacent else 'currentA'
        record['assisted']=corrected(project,native[selected],codes,ids,ref,work)
        if adjacent:
            record['adjacentWeightsSha256']=sha(ADJACENT_WEIGHTS)
            record['motionConditions']={'A':baseline,'B':'confirmed source and pivot','C':selected}
        if motion:record['motion']=compare_motion(model,{'A':native[baseline],'B':native[selected],'C':native[selected]},ref,codes,ids,out)
        write(out/'result.json',record)
        return record


def summarize(reports):
    def rate(rows,category):
        return sum(r[category]/r['points'] for r in rows)/len(rows)
    by_method={}
    for method in next(iter(reports.values()))['counts']:
        records=[r['counts'][method] for r in reports.values()]
        by_method[method]={k:rate(records,k) for k in ('correct','wrong','abstained')}
        by_method[method]['leastAuthorCorrect']=min(r['correct']/r['points'] for r in records)
    adjusted=[r['assisted']['after']['outsideConfirmedObjects'] for r in reports.values()]
    return {'authors':list(reports),'equalAuthorMean':by_method,'excludedConfirmedObjects':{k:rate(adjusted,k) for k in ('correct','wrong','abstained')},
            'completeHumanBaseline':None,'humanOperationSeconds':None}


if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('cohort',type=Path);ap.add_argument('out',type=Path)
    ap.add_argument('--points-only',action='store_true');ap.add_argument('--case',action='append');ap.add_argument('--algorithm',type=Path);args=ap.parse_args()
    registry=args.cohort/'freeze.json';reg=json.loads(registry.read_bytes());selected=args.case or list(reg['cases'])
    algorithm=json.loads(args.algorithm.read_bytes()) if args.algorithm else reg
    adjacent=bool(args.algorithm)
    if adjacent and (algorithm['dataSha256']!=sha(registry) or algorithm['method']!='dual-parser-visible-border-v2'):
        raise ValueError('算法登记与当前样本或模型版本不符')
    if not algorithm['codeSha256']:raise ValueError('需要先冻结算法、阈值及执行入口')
    for filename,expected in algorithm['codeSha256'].items():
        if code_sha(HERE/filename)!=expected:raise ValueError('请在该次登记的源码版本运行 · '+filename)
    for weight in ([WEIGHTS,ADJACENT_WEIGHTS] if adjacent else [WEIGHTS]):
        if sha(weight)!=algorithm['weightsSha256'][weight.name] or json.loads(weight.read_bytes())['minimumScore']!=algorithm['autoThreshold']:
            raise ValueError('权重或判定阈值与登记版本不符')
    model=Models(portrait=True,depth=False,offline=True);reports={}
    for name in selected:
        reports[name]=evaluate(args.cohort/name,reg['cases'][name],args.out/name,model,not args.points_only,adjacent=adjacent)
        print(name,reports[name]['counts']['native/'+('adjacentC' if adjacent else 'fusionC')]['correct'],flush=True)
    write(args.out/'summary.json',summarize(reports))
