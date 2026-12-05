"""Inspect intact or cut source SVG strokes at rest using the same browser query as Studio."""
import argparse
import json
import os
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
from observe import browser_for,open_page,pack
from release_assets import collect

def measure(project,query,destination):
    if destination.exists():raise FileExistsError('请选择新的笔触检查输出文件')
    model=json.loads(project.read_text(encoding='utf-8-sig'));collect(model,project,[])
    destination.parent.mkdir(exist_ok=True,parents=True)
    with tempfile.TemporaryDirectory(dir=destination.parent) as folder,sync_playwright() as api,browser_for(api) as browser:
        temp=Path(folder);source=temp/'model.json';source.write_text(json.dumps(model),encoding='utf8')
        entry=temp/'player.html';pack(source,entry);page=open_page(browser,entry,(720,640),False)
        result=page.evaluate('q=>studio.sourceStroke(q)',query);page.close()
        report=temp/'measured.json';report.write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n',encoding='utf8',newline='\n')
        if os.name=='nt':os.rename(report,destination)
        else:os.link(report,destination)
    return result

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('project',type=Path);parser.add_argument('query',type=Path);parser.add_argument('output',type=Path)
    a=parser.parse_args();result=measure(a.project,json.loads(a.query.read_text(encoding='utf-8-sig')),a.output);print(result['id'])
