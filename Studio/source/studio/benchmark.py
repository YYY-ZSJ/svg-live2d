"""Measure the real project player at its own viewport and a 1024 px long edge."""
import argparse
import hashlib
import json
import os
import platform
import subprocess
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright
from observe import CHROME_FLAGS, browser_for, open_page, pack


def computer():
    info={'system':platform.platform(),'architecture':platform.machine(),'logicalProcessors':os.cpu_count(),
          'processor':platform.processor()}
    if platform.system()=='Windows':
        result=subprocess.run(['powershell','-NoProfile','-Command',
            "Get-CimInstance Win32_Processor | Select-Object -ExpandProperty Name"],capture_output=True,text=True,errors='replace')
        if result.returncode==0:info['processor']=result.stdout.strip()
    return info


def count_tree(tree):
    if not isinstance(tree,list):return 0,0
    nodes,paths=1,int(tree[0].split(':')[-1]=='path')
    for c in tree[2:]:
        n,p=count_tree(c);nodes+=n;paths+=p
    return nodes,paths


def run(project,browser,tmp):
    model=json.loads(project.read_text(encoding='utf-8-sig'));w,h=model['view'][2:]
    native=tuple(max(1,round(x)) for x in [w,h])
    standard=tuple(max(1,round(x*1024/max(w,h))) for x in [w,h])
    root=tmp/'player.html';pack(project,root)
    tests=[]
    for size in dict.fromkeys([standard,native]):
        page=open_page(browser,root,size);page.bring_to_front()
        try:
            stats=page.evaluate('studio.benchmark()')
            if tuple(round(v) for v in stats['viewportCSS'])!=size:raise ValueError('实际画幅不符')
            tests.append({'size':size,**stats})
        finally:page.context.close()
    nodes,paths=count_tree(model['source']['svg'])
    return {'project':project.name,'projectSha256':hashlib.sha256(project.read_bytes()).hexdigest(),
            'playerSha256':hashlib.sha256(root.read_bytes()).hexdigest(),'sourceNodes':nodes,
            'sourcePaths':paths,'nativeSize':native,'results':tests}


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output',type=Path)
    parser.add_argument('projects',nargs='+',type=Path);args=parser.parse_args()
    with sync_playwright() as api,browser_for(api) as browser,tempfile.TemporaryDirectory() as temp:
        report={'machine':computer(),'browser':browser.version,'chromeFlags':CHROME_FLAGS,'headless':True,
                'method':'前台 headless Chrome，软件渲染，DPR 1。预热 30 帧后 120 个均匀动作时刻。evaluation 为同步 seek 求值；frameInterval 为相邻 requestAnimationFrame 时间差，包含布局、绘制调度和计数开销。两者均不含截图编码。',
                'projects':[run(project,browser,Path(temp)) for project in args.projects]}
    args.output.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
    print([(p['project'],[(r['size'],round(r['evaluation']['p95Ms'],2),round(r['frameInterval']['p95Ms'],2)) for r in p['results']]) for p in report['projects']])


if __name__=='__main__':main()
