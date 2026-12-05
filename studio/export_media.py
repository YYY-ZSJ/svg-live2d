"""Export a portable SVG pose, RGBA PNG, numbered PNG ZIP or animated GIF from the live Studio renderer."""
import argparse
import hashlib
import json
import os
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
from observe import browser_for,open_page,pack
from release_assets import collect
from export_movie import movie


def export(project,output,options):
    project=Path(project).resolve(strict=True);output=Path(output).resolve()
    if output.exists():raise FileExistsError(f'输出已存在，请另选文件名：{output}')
    data=project.read_bytes();model=json.loads(data.decode('utf-8-sig'));collect(model,project,[])
    output.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output.parent) as d:
        tmp=Path(d);snapshot=tmp/'input.json';snapshot.write_text(json.dumps(model),encoding='utf-8')
        html=tmp/'player.html';pack(snapshot,html)
        with sync_playwright() as api,browser_for(api) as browser:
            page=open_page(browser,html,(600,600),capture=False);page.set_default_timeout(0)
            def download_to(stage, settings):
                url=page.evaluate("async opts=>URL.createObjectURL(await studio.exportMedia(opts))",settings)
                try:
                    with page.expect_download(timeout=15000) as download:
                        page.evaluate("u=>{const a=document.createElement('a');a.href=u;a.download='result';a.click();}",url)
                    download.value.save_as(stage)
                finally:
                    page.evaluate("u=>URL.revokeObjectURL(u)",url)
            if options['format']=='mp4':
                stage=movie(tmp, download_to, options)
            else:
                stage=tmp/'result';download_to(stage,options)
        # Link publication is atomic and also refuses a competing process that creates the same destination.
        if os.name=='nt':os.rename(stage,output)
        else:os.link(stage,output)
    with output.open('rb') as stream:checksum=hashlib.file_digest(stream,'sha256').hexdigest()
    return {'file':str(output),'format':options['format'],'sourceProjectSha256':hashlib.sha256(data).hexdigest(),
            'outputSha256':checksum,'bytes':output.stat().st_size}


def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('project',type=Path);p.add_argument('output',type=Path)
    p.add_argument('--format',choices=('png','svg','png-sequence','gif','wav','mp4'));p.add_argument('--width',type=int);p.add_argument('--height',type=int)
    p.add_argument('--view',type=float,nargs=4,metavar=('X','Y','WIDTH','HEIGHT'))
    still=p.add_mutually_exclusive_group();still.add_argument('--time',type=float);still.add_argument('--pose',type=json.loads)
    for name in ['start','end','fps']:p.add_argument('--'+name,type=float)
    p.add_argument('--include-end',dest='includeEnd',default=None,action='store_true')
    p.add_argument('--loop',action=argparse.BooleanOptionalAction,default=None)
    a=vars(p.parse_args());source=a.pop('project');output=a.pop('output')
    a['format']=a['format'] or {'.png':'png','.svg':'svg','.gif':'gif','.zip':'png-sequence','.wav':'wav','.mp4':'mp4'}.get(output.suffix.lower())
    if not a['format']:p.error('请指定 --format 或合适的文件扩展名')
    print(json.dumps(export(source,output,{k:v for k,v in a.items() if v is not None}),ensure_ascii=False))


if __name__=='__main__':main()
