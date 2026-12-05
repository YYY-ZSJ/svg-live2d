"""Sample a contact in the same offline Chromium SVG runtime as Studio; optionally confirm into a new project."""
import argparse
import json
import shutil
import subprocess
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright
from observe import HERE,browser_for,open_page,pack


def analyze(project,rule):
    with tempfile.TemporaryDirectory() as tmp:
        player=Path(tmp)/'probe.html';pack(project,player)
        with sync_playwright() as api,browser_for(api) as browser:
            page=open_page(browser,player,(720,720),capture=False)
            return page.evaluate('r=>studio.exposure(r)',rule)


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('project',type=Path);p.add_argument('rule',type=Path);p.add_argument('report',type=Path)
    p.add_argument('--apply-to',type=Path);p.add_argument('--confirm');args=p.parse_args()
    if args.apply_to and (not args.confirm or not args.confirm.strip() or args.apply_to.exists()):p.error('应用补片需要 --confirm 和新的输出工程名')
    result=analyze(args.project,json.loads(args.rule.read_text(encoding='utf-8-sig')))
    args.report.parent.mkdir(parents=True,exist_ok=True);args.report.write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
    if args.apply_to and result['proposal']:
        args.apply_to.parent.mkdir(parents=True,exist_ok=True)
        with tempfile.TemporaryDirectory(dir=args.apply_to.parent) as stage:
            draft=Path(stage)/'packed.json';shutil.copyfile(args.project,draft)
            subprocess.run(['node',str(HERE/'cli.mjs'),'apply',str(draft),'-'],input=json.dumps({'op':'exposure.apply','candidate':result,'note':args.confirm}),text=True,encoding='utf-8',check=True)
            draft.replace(args.apply_to)
    print(json.dumps({k:result[k] for k in ['sourceRevision','grid','missingUnion','unsupported']},ensure_ascii=False,indent=2))
