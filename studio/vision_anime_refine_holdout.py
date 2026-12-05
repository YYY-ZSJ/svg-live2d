"""Run the preregistered visible-material and local-axis comparison on the two new full-body illustrations."""
import argparse
import json
from pathlib import Path
import tempfile

from import_svg import import_project
from verify_structure import write
from vision_anime_assets import HERE,SPEC
from vision_anime_holdout import digest
from vision_anime_refine import optional_expert
from vision_anime_refine_study import raw_for,score_one
from vision_capture import grab
from vision_structure import CACHE

BASE=HERE/'examples/holdout/material-axis-2'


def run(out,cache):
    import hashlib
    frozen=json.loads((BASE/'freeze.json').read_bytes())
    for file,expected in frozen['programsSha256LF'].items():
        if digest(HERE/file,True)!=expected:raise ValueError('请在登记版本运行 '+file)
    if frozen['animeWeightSha256']!=SPEC['weightSha256']:raise ValueError('动漫权重变化')
    for file,sha in frozen['previousWeightsSha256'].items():
        if digest(CACHE/file)!=sha:raise ValueError('独立专家权重变化 '+file)
    out.mkdir(parents=True,exist_ok=False);cache.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as folder:
        t=Path(folder);items={}
        for name,entry in frozen['cases'].items():
            case=BASE/name
            for file,expected in entry['sha256'].items():
                if digest(case/file,file.endswith('.json'))!=expected:raise ValueError('源文件/参考点变化 '+name+'/'+file)
            model=import_project(case/'source.svg');ref=json.loads((case/'reference.json').read_bytes())
            p=t/(name+'.json');write(p,model);rgb,codes,table=grab(p,model['view'],max(ref['rasterSize']),offline=True)
            sha=hashlib.sha256(rgb.tobytes()).hexdigest()
            if sha!=ref['rgbSha256']:raise ValueError('登记渲染变化 '+name)
            old,_=optional_expert(model,rgb,codes,table)
            if old is None:raise ValueError('首测需要两个已注册的解析器')
            items[name]=(model,ref,old,None,p,rgb,codes,table,sha)
        raw=raw_for(items,cache,t);summary={}
        for name,case in items.items():
            result_dir=out/name;result_dir.mkdir();r=score_one(name,case,raw[name],result_dir,cache,fixed_motion=True)
            summary[name]={k:{a:v[a] for a in ('correct','wrong','abstained')} for k,v in r['methods'].items()}
            print(name,summary[name],flush=True)
    write(out/'summary.json',{'independentAuthors':list(items),'counts':summary})


if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('output',type=Path);ap.add_argument('--cache',type=Path,required=True)
    args=ap.parse_args();run(args.output,args.cache)
