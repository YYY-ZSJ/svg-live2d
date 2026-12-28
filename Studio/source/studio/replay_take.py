"""Replay a Studio command script in an isolated project and compare independently decoded PNGs."""
import argparse
import hashlib
import io
import json
import os
import tempfile
import zipfile
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright
from observe import browser_for,download_blob_url,open_page,pack
from release_assets import collect


def digest(data):
    return hashlib.sha256(data).hexdigest()


def read_report(path):
    with zipfile.ZipFile(path) as z:
        report=json.loads(z.read('observation.json'))
        for view in report['views']:
            for f in view['frames']:
                with Image.open(io.BytesIO(z.read(f['name']))) as png:
                    size=(view['width'],view['height'])
                    if png.size!=size or digest(png.convert('RGBA').tobytes())!=f['rgbaSha256']:
                        raise ValueError(f'{path.name} {f["name"]} 与声明的 RGBA 校验不一致')
    return report


def compare(a,b):
    mismatches=[]
    def check(where,left,right):
        if left!=right:mismatches.append(where)
    for k in ['schema','base','result','commandsSha256','trace','browser','inspect','events']:
        check(k,a.get(k),b.get(k))
    check('视窗数量',len(a['views']),len(b['views']))
    for v,w in zip(a['views'],b['views']):
        header=lambda s:{k:s[k] for k in ['id','view','width','height']}
        check(v['id']+' 画幅',header(v),header(w))
        check(v['id']+' 帧数',len(v['frames']),len(w['frames']))
        for i,(p,q) in enumerate(zip(v['frames'],w['frames'])):
            fields=[k for k in ['time','name','observationSha256','observation','rgbaSha256'] if p.get(k)!=q.get(k)]
            if fields:mismatches.append({'view':v['id'],'frame':i+1,'time':p['time'],'different':fields})
    return {'match':not mismatches,'mismatchCount':len(mismatches),'firstDifferences':mismatches[:10]}


def record(project,specfile,output,against=None):
    source=Path(project).resolve(strict=True);output=Path(output).resolve()
    if output.exists():raise FileExistsError(f'选择一个新文件以保存观察记录：{output}')
    raw=source.read_bytes();m=json.loads(raw.decode('utf-8-sig'));collect(m,source,[])
    script=Path(specfile).read_bytes();spec=json.loads(script.decode('utf-8-sig'))
    output.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output.parent) as d:
        tmp=Path(d);working=tmp/'input.json';working.write_text(json.dumps(m),encoding='utf8')
        html=tmp/'frozen.html';pack(working,html)
        stage=tmp/'take.zip'
        with sync_playwright() as api,browser_for(api) as browser:
            page=open_page(browser,html,(700,600),False)
            url=page.evaluate('async s=>URL.createObjectURL((await studio.replay(s)).archive)',spec)
            download_blob_url(page,stage,url)
        provenance={'projectFileSha256':digest(raw),'scriptFileSha256':digest(script),'packedPlayerSha256':digest(html.read_bytes())}
        with zipfile.ZipFile(stage,'a') as z:z.writestr('execution.json',json.dumps(provenance,indent=2))
        report=read_report(stage)
        result={'output':str(output),'base':report['base'],'result':report['result'],'sourceFiles':provenance,
                'images':sum(len(v['frames']) for v in report['views']),'eventHits':sum(len(w['hits']) for w in report['events'])}
        if against:result['comparison']=compare(read_report(Path(against)),report)
        if os.name=='nt':os.rename(stage,output)
        else:os.link(stage,output)
    return result


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('project');p.add_argument('script');p.add_argument('output');p.add_argument('--against',type=Path)
    args=p.parse_args();result=record(args.project,args.script,args.output,args.against)
    print(json.dumps(result,ensure_ascii=False))
    if not result.get('comparison',{}).get('match',True):raise SystemExit(2)
