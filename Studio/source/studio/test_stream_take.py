"""用离线试播驱动实际渲染和录制，禁用媒体设备。只保留动作 JSON 与统计。"""
import argparse
import hashlib
import json
import math
from pathlib import Path
import subprocess
import tempfile
import time
from playwright.sync_api import sync_playwright
from observe import HERE
from test_stream_endurance import await_signal


def run(args):
    args.output.mkdir(parents=True)
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api:
        html = Path(tmp)/'preview.html'
        cmd = ['node', HERE/'cli.mjs','stream',args.project,html]
        if args.profile:
            cmd.extend(['--profile',args.profile])
        subprocess.run(cmd,check=True,stdout=subprocess.DEVNULL)
        flags = ['--disable-background-timer-throttling','--disable-renderer-backgrounding','--enable-precise-memory-info']
        with api.chromium.launch(channel='chrome',args=flags) as browser:
            errors = []
            p = browser.new_page(viewport={'width':1280,'height':780},offline=True)
            p.on('pageerror',lambda e:errors.append(str(e)[:200]))
            p.add_init_script("""window.mediaRequests=0;
              navigator.mediaDevices.getUserMedia=()=>{mediaRequests++;throw Error('不允许使用设备')};""")
            p.goto(html.as_uri())
            await_signal(p,'window.streamStudio?.stats().animationFrames>2',timeout=60000)
            p.click('#demo')
            await_signal(p,'streamStudio.stats().both>6')
            p.select_option('#recordScope','follow')
            p.select_option('#recordRate',str(args.fps))
            p.click('#record')
            start=time.monotonic()
            samples=[]
            while True:
                t=time.monotonic()-start
                row=p.evaluate("""()=>({...streamStudio.stats(),media:mediaRequests,
                  bytes:performance.memory.usedJSHeapSize,
                  text:document.querySelector('#takeStatus').textContent})""")
                assert row['camera']==row['mic']=='off' and row['media']==0 and not errors, (row,errors)
                samples.append(dict(seconds=round(t,3),**row))
                print(round(t,1),row['text'],row['animationFrames'],row['fps'],row['bytes'],flush=True)
                if t>=args.seconds:
                    break
                p.wait_for_timeout(min(30,args.seconds-t)*1000)
            with p.expect_download(timeout=60000) as export:
                p.click('#record')
            path=args.output/'take.json'
            export.value.save_as(path)
            assert not errors and not p.evaluate('mediaRequests')
            version=browser.version
    data=json.loads(path.read_text(encoding='utf8'))
    channels=list(data[0]['pose'])
    assert channels
    assert all(set(row)=={'time','pose'} and list(row['pose'])==channels and
               all(math.isfinite(v) for v in row['pose'].values()) for row in data)
    delta=[b['time']-a['time'] for a,b in zip(data,data[1:])]
    elapsed=data[-1]['time']-data[0]['time']
    assert min(delta)>0 and len(data)<=2+elapsed*args.fps
    assert elapsed>=args.seconds-1
    varied=sum(max(row['pose'][k] for row in data)>min(row['pose'][k] for row in data) for k in channels)
    assert varied>0
    report=dict(chrome=version,modelSHA256=hashlib.sha256(args.project.read_bytes()).hexdigest(),
                takeSHA256=hashlib.sha256(path.read_bytes()).hexdigest(),bytes=path.stat().st_size,
                fps=args.fps,seconds=elapsed,frames=len(data),channels=len(channels),varying=varied,
                maxGap=max(delta),samples=samples)
    (args.output/'stats.json').write_text(json.dumps(report,indent=2,ensure_ascii=False),encoding='utf8',newline='\n')
    print({k:v for k,v in report.items() if k!='samples'})


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('project',type=Path)
    parser.add_argument('output',type=Path)
    parser.add_argument('--profile',type=Path)
    parser.add_argument('--fps',type=int,choices=[24,30,60,120],default=30)
    parser.add_argument('--seconds',type=float,default=600)
    run(parser.parse_args())
