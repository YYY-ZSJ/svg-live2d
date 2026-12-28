"""离线检查分层 PSD，生成编号图并将新稿另存为 Studio 工程。"""
import argparse
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

from playwright.sync_api import Error as BrowserError
from cli_artifacts import new_outputs,publish,request
from observe import HERE,browser_for,open_page,sync_playwright


def review_page(html,assets):
    script="import {exportPsdReview} from './psd-editor.mjs';exportPsdReview(...process.argv.slice(1));"
    args=['node','--input-type=module','-e',script,str(html)]
    if assets:args.append(str(Path(assets).resolve(strict=True)))
    run=subprocess.run(args,cwd=HERE,capture_output=True,encoding='utf8')
    if run.returncode:
        message=next((s for s in run.stderr.splitlines() if s.startswith(('Error:','TypeError:','SyntaxError:'))),None)
        raise ValueError(message or '无法构建本地 PSD 检查页，请核对解码包和许可文件')


def download(page,stage,field,path):
    with page.expect_download() as event:
        stage.evaluate("""(s,k)=>{
          const link=document.createElement('a');
          link.download=k+'.json';
          link.href=URL.createObjectURL(new Blob([JSON.stringify(s[k])],{type:'application/json'}));
          link.click();
        }""",field)
    event.value.save_as(path)


def files(args):
    outputs=new_outputs(args,'out','sheet','report')
    for k,path in outputs.items():
        if k!='sheet' and path.suffix.lower()!='.json':raise ValueError('--out 和 --report 使用 .json 文件')
    return outputs


def run(args):
    is_psd=args.source.suffix.lower()=='.psd'
    if not is_psd and args.source.suffix.lower()!='.json':
        raise ValueError('只支持 RGB 8 位分层 PSD 和 Studio 工程 JSON')
    if not is_psd and (args.base or args.out):raise ValueError('--base 和 --out 需要 PSD 原稿')
    if args.base and args.base.suffix.lower()!='.json':raise ValueError('--base 需要已绑定的工程 JSON')
    spec=request(args.spec)
    inputs=[str(path.resolve(strict=True)) for path in (args.source,args.base) if path]
    outputs=files(args)
    assets=args.assets or os.environ.get('SVG_STUDIO_PSD_ASSETS')
    if is_psd and not assets:raise ValueError('请用 --assets 指定分层 PSD 编辑器的解码目录，详见 分层PSD.md')
    with tempfile.TemporaryDirectory() as temp:
        folder=Path(temp);html=folder/'review.html'
        review_page(html,assets if is_psd else None)
        with sync_playwright() as api,browser_for(api) as browser:
            page=open_page(browser,html,(900,900),False,offline=True)
            page.evaluate("""()=>{
              const file=document.createElement('input');
              file.type='file';file.id='psd-inputs';file.multiple=true;
              document.body.append(file);
            }""")
            page.set_input_files('#psd-inputs',inputs)
            stage=page.evaluate_handle("""async options=>{
              const {psdReview}=await import('studio/psd-review.mjs');
              return psdReview(document.getElementById('psd-inputs').files,options);
            }""",dict(isPsd=is_psd,spec=spec,draw=bool(args.sheet)))
            result=stage.evaluate('s=>s.result')
            if args.sheet:page.locator('#psd-sheet').screenshot(path=folder/'sheet',type='png',timeout=30000)
            if args.out:download(page,stage,'model',folder/'out')
            if args.report:download(page,stage,'details',folder/'report')
        publish(folder,outputs)
    result={k:v for k,v in result.items() if v is not None}
    result['mode']='saved' if args.out else 'preview' if is_psd else 'inspect'
    if outputs:result['files']={k:str(v) for k,v in outputs.items()}
    return result


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('source',type=Path,help='分层 PSD 或已有 PSD 工程')
    p.add_argument('spec',nargs='?',help='筛选与改稿规则，JSON、文件或 -')
    p.add_argument('--assets',type=Path,help='已安装固定 ag-psd 解码器和许可的目录')
    p.add_argument('--base',type=Path,help='更新前的 Studio 工程')
    p.add_argument('--out',type=Path,help='另存 Studio 工程，省略仅预览')
    p.add_argument('--sheet',type=Path,help='静止合成和局部图层的编号 PNG')
    p.add_argument('--report',type=Path,help='完整改稿报告 JSON')
    try:
        print(json.dumps(run(p.parse_args()),ensure_ascii=False,separators=(',',':')))
    except (ValueError,OSError,BrowserError) as error:
        message=str(error).splitlines()[0][:320]
        print(json.dumps(dict(ok=False,error=message),ensure_ascii=False,separators=(',',':')),file=sys.stderr)
        raise SystemExit(1)
