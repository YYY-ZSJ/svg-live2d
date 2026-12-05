"""Run both offline backends on two preregistered new authors and retain per-point predictions and replay measurements."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile
from time import perf_counter
from PIL import Image

from import_svg import import_project
from verify_structure import visible_scores,write
from vision_anime_assets import HERE,SPEC
from vision_anime_benchmark import score
from vision_anime_structure import infer_files
from vision_capture import grab
from vision_structure import Models,analyze,evidence
from vision_vectorize import vectorize
from weights import CACHE

BASE=HERE/'examples/holdout/anime-parser-2'


def digest(p,lf=False):
    b=p.read_bytes();return hashlib.sha256(b.replace(b'\r\n',b'\n') if lf else b).hexdigest()


def run(out):
    frozen=json.loads((BASE/'freeze.json').read_bytes())
    for name,sha in frozen['programsSha256LF'].items():
        if digest(HERE/name,True)!=sha:raise ValueError('请使用登记提交 '+name)
    for name,item in frozen['cases'].items():
        for file,sha in item['sha256'].items():
            if digest(BASE/name/file,file.endswith('.json'))!=sha:raise ValueError('原图或点位变化 '+name+'/'+file)
    if SPEC['weightSha256']!=frozen['animeWeightSha256']:raise ValueError('动漫权重与登记不同')
    for name,sha in frozen['previousWeightsSha256'].items():
        if digest(CACHE/name)!=sha:raise ValueError('基础解析权重与登记不同 '+name)
    out.mkdir(parents=True,exist_ok=False);results={}
    with tempfile.TemporaryDirectory() as folder:
        t=Path(folder);jobs=[];cases={}
        old=Models(portrait=True,depth=False,offline=True)
        for name,item in frozen['cases'].items():
            case=BASE/name;src=case/'source.svg';ref=json.loads((case/'reference.json').read_bytes())
            p=t/(name+'.json');model=import_project(src);write(p,model)
            rgb,codes,ids=grab(p,model['view'],max(ref['rasterSize']),offline=True)
            if hashlib.sha256(rgb.tobytes()).hexdigest()!=ref['rgbSha256']:raise ValueError('原图固定相机变化')
            pic=t/(name+'.png');Image.fromarray(rgb).save(pic);raw=t/(name+'.npz')
            jobs.append({'image':str(pic),'output':str(raw)})
            start=perf_counter();scene,arrays=analyze(rgb,old);elapsed=perf_counter()-start
            structure=evidence(model,rgb,codes,ids,scene,arrays,'material-consensus')
            structure['sourceFingerprint']=json.loads(subprocess.check_output(['node',str(HERE/'cli.mjs'),'fingerprint',str(p)]))['sha256']
            rebuilt,region,table=vectorize(pic,rgb,arrays[2],arrays[1])
            prior_raster=evidence(rebuilt,rgb,region,table,scene,arrays,'material-consensus')
            prior={'consensusNative':visible_scores(structure,codes,ids,ref)['points'],'rgbAlone':visible_scores(prior_raster,region,table,ref)['points']}
            cases[name]=((ref,model,structure,rgb,codes,ids,raw,pic),prior,elapsed)
        infer_files(jobs)
        for name,(case,prior,elapsed) in cases.items():
            row=score(name,*case,out/name,previous_rows=prior);row['previousForwardSeconds']=elapsed;write(out/name/'result.json',row)
            results[name]=row['methods'];print(name,{k:(v['correct'],v['wrong'],v['abstained']) for k,v in row['methods'].items()},flush=True)
    write(out/'summary.json',{'registeredAuthors':list(frozen['cases']),'counts':results})


if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('output',type=Path);run(ap.parse_args().output)
