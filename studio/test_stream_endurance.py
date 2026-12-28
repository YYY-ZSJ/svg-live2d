"""本机合成面捕 + Chrome 虚拟声卡。仅接收离线示例 fox 直播页，禁止接入真实设备。"""
import argparse
import hashlib
import json
import math
import threading
import time
from pathlib import Path
from playwright.sync_api import sync_playwright

WATCH = """()=>{
  const root=document.querySelector('#stage>div').shadowRoot;
  const get=id=>root.querySelector('#'+id);
  const nodes=['head','eye0','mouth'].map(get);
  if(!nodes.every(Boolean))throw Error('请用 example-fox.mjs 生成直播页');
  const values=()=>nodes.map((node,i)=>{
    const m=node.getCTM(),k=root.querySelector('svg').getScreenCTM().a;
    return i===0?m.e:Math.hypot(m.c,m.d)/k;
  });
  const neutral=values();
  let last=performance.now(),report;
  window.sampleWindow=()=>{
    const old=report;report={count:0,low:[...neutral],high:[...neutral],maxGap:0,maxFrameMs:0,overBudget:0};return old;
  };
  window.comparePose=()=>values().map((v,i)=>Math.abs(v-neutral[i]));
  window.sampleWindow();
  let frameAt;
  function frame(t){
    if(frameAt!=null){
      report.maxFrameMs=Math.max(report.maxFrameMs,t-frameAt);
      if(t-frameAt>1000/30)report.overBudget++;
    }
    frameAt=t;requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  setInterval(()=>{
    const t=performance.now();report.maxGap=Math.max(report.maxGap,t-last);last=t;
    values().forEach((v,i)=>{
      report.low[i]=Math.min(v,report.low[i]);report.high[i]=Math.max(v,report.high[i]);
    });
    report.count++;
  },60);
}"""


def sender(ws, halt, disconnect):
    from websockets.exceptions import ConnectionClosed
    try:
        while not halt.is_set():
            t=time.monotonic()
            data=dict(yaw=27*math.sin(2*t),pitch=14*math.cos(3*t),blink=1 if t%2<.32 else 0)
            ws.send(json.dumps(data))
            if disconnect.is_set():
                disconnect.clear()
                return
            halt.wait(1/30)
    except ConnectionClosed:
        pass


def await_signal(page, expression, timeout=10000):
    deadline=time.monotonic()+timeout/1000
    while time.monotonic()<deadline:
        if page.evaluate(expression):
            return
        page.wait_for_timeout(40)
    raise AssertionError((expression,page.evaluate('window.streamStudio?.stats()')))


def endurance(page, port, seconds, disconnect):
    await_signal(page,'window.streamStudio?.stats().animationFrames>6')
    page.evaluate(WATCH)
    page.fill('#port',str(port))
    page.click('#connect')
    page.click('#mic')
    await_signal(page,"streamStudio.stats().both>10 && streamStudio.stats().audible>0")
    print('虚拟声卡和本机数值协议就绪', flush=True)
    page.evaluate('sampleWindow()')
    before=page.evaluate('streamStudio.stats()')
    start=time.monotonic()
    windows=[]
    while True:
        remaining=seconds-(time.monotonic()-start)
        if remaining<.1:
            break
        page.wait_for_timeout(1000*(remaining if remaining<65 else 60))
        window=page.evaluate('sampleWindow()')
        window['motion']=[round(hi-lo,4) for lo,hi in zip(window.pop('low'),window.pop('high'))]
        window['seconds']=round(time.monotonic()-start,3)
        windows.append(window)
        print(window,flush=True)
    measured=time.monotonic()-start
    stats=page.evaluate('streamStudio.stats()')
    report=dict(seconds=measured,windows=windows,before=before,stats=stats)
    disconnect.set()
    await_signal(page,"streamStudio.stats().link==='retry'",timeout=5000)
    await_signal(page,"streamStudio.stats().connections>=2&&streamStudio.stats().link==='on'",timeout=8000)
    page.wait_for_timeout(1300)
    report['afterReconnect']=page.evaluate('streamStudio.stats()')
    page.click('#stop')
    page.wait_for_timeout(1900)
    report['neutralError']=page.evaluate('comparePose()')
    report['final']=page.evaluate('streamStudio.stats()')
    return report


def run(html, seconds, output):
    from websockets.sync.server import serve
    disconnect,halt=threading.Event(),threading.Event()
    flags=['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream',
           '--disable-background-timer-throttling','--disable-renderer-backgrounding']
    with serve(lambda ws:sender(ws,halt,disconnect),'127.0.0.1',0) as server:
        port=server.socket.getsockname()[1]
        thread=threading.Thread(target=server.serve_forever,daemon=True)
        thread.start()
        errors=[]
        try:
            with sync_playwright() as api,api.chromium.launch(channel='chrome',args=flags) as browser:
                page=browser.new_page(viewport={'width':1140,'height':760})
                page.on('pageerror',lambda e:errors.append(str(e)[:300]))
                page.goto(html.resolve().as_uri()+'?renderer=svg')
                report=endurance(page,port,seconds,disconnect)
                report.update(chrome=browser.version,errors=errors,flags=flags,source='synthetic',sha256=hashlib.sha256(html.read_bytes()).hexdigest())
                output.write_text(json.dumps(report,indent=2),encoding='utf8',newline='\n')
        finally:
            halt.set()
            server.shutdown()
            thread.join(2)
    stats=report['stats']
    assert not errors,errors
    assert report['seconds']>=seconds-.1
    assert stats['both']-report['before']['both']>=seconds*20 and stats['audible']>=seconds
    assert stats['connections']==1 and report['afterReconnect']['connections']==2
    assert report['afterReconnect']['both']>stats['both']
    assert report['final']['mic']==report['final']['link']=='off'
    assert max(report['neutralError'])<.05,report['neutralError']
    assert all(h>1 and e>.5 and m>.08 for h,e,m in (s['motion'] for s in report['windows']))


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('html',type=Path)
    parser.add_argument('output',type=Path)
    parser.add_argument('--seconds',type=float,default=600)
    opts=parser.parse_args()
    run(opts.html,opts.seconds,opts.output)
