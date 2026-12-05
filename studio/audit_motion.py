"""Run an isolated pose audit through the same published browser API as the editor."""
import argparse
import json
import os
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
from observe import browser_for,open_page,pack
from release_assets import collect


def audit(project,script,destination):
    if destination.exists():raise FileExistsError('请使用新的运动诊断输出路径')
    model=json.loads(project.read_text(encoding='utf-8-sig'));collect(model,project,[])
    spec=json.loads(script.read_text(encoding='utf-8-sig'))
    destination.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(dir=destination.parent) as d,sync_playwright() as api,browser_for(api) as browser:
        d=Path(d);src=d/'model.json';src.write_text(json.dumps(model),encoding='utf8')
        page=d/'player.html';pack(src,page);p=open_page(browser,page,(750,650),False)
        report=p.evaluate('s=>studio.auditMotion(s)',spec)
        result=d/'report.json';result.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
        if os.name=='nt':os.rename(result,destination)
        else:os.link(result,destination)
    return {'passed':report['passed'],'frames':len(report['frames']),'issues':report['summary'],'output':str(destination)}


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('project',type=Path);p.add_argument('script',type=Path);p.add_argument('output',type=Path)
    args=p.parse_args();result=audit(args.project,args.script,args.output);print(json.dumps(result,ensure_ascii=False))
    if not result['passed']:raise SystemExit(2)
