"""对本机直播页做一次短时检查。默认只用模拟设备，真实设备必须显式传入 --real。"""
import argparse
from contextlib import contextmanager
import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import threading
import time
from playwright.sync_api import sync_playwright


@contextmanager
def local_page(html):
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            if self.path!='/stream':
                self.send_error(404)
                return
            self.send_response(200)
            self.send_header('Content-Type','text/html; charset=utf-8')
            self.send_header('Cache-Control','no-store')
            self.send_header('Permissions-Policy','camera=(self), microphone=(self)')
            self.send_header('Content-Length',str(len(html)))
            self.end_headers()
            self.wfile.write(html)

        def log_message(self, *args):
            pass

    with ThreadingHTTPServer(('127.0.0.1',0),Handler) as server:
        thread=threading.Thread(target=server.serve_forever,daemon=True)
        thread.start()
        try:
            yield 'http://127.0.0.1:'+str(server.server_port)
        finally:
            server.shutdown()
            thread.join(timeout=2)


# Count tracks and close late permission responses. No stream, image, sound or pose leaves the page.
WATCHDOG="""(()=>{
  const devices=navigator.mediaDevices,open=devices.getUserMedia.bind(devices),tracks=[];
  let stopped=false,timer;
  window.endProbe=()=>{
    stopped=true;clearTimeout(timer);
    window.streamStudio?.stop();
    tracks.forEach(t=>t.stop());
    return {opened:tracks.length,ended:tracks.filter(t=>t.readyState==='ended').length};
  };
  devices.getUserMedia=async args=>{
    if(stopped)throw Error('探测已结束');
    timer??=setTimeout(endProbe,14000);
    const stream=await open(args);
    tracks.push(...stream.getTracks());
    if(stopped)endProbe();
    return stream;
  };
})();"""


def probe(browser,origin):
    context=browser.new_context(accept_downloads=False,service_workers='block')
    context.grant_permissions(['camera','microphone'],origin=origin)
    context.route('**/*',lambda route:route.continue_() if route.request.url==origin+'/stream' else route.abort())
    page=context.new_page()
    page.set_default_timeout(3500)
    page.add_init_script(WATCHDOG)
    report={}
    try:
        page.goto(origin+'/stream',timeout=20000)
        page.wait_for_selector('#camera')
        ready=time.monotonic()
        while not page.evaluate('!!window.streamStudio') and time.monotonic()-ready<20:
            page.wait_for_timeout(80)
        assert page.evaluate("!!window.streamStudio && document.getElementById('vision').textContent!=='null'")
        assert page.evaluate("streamStudio.stats().channels>0")
        start=time.monotonic()
        page.click('#camera')
        page.click('#mic')
        while time.monotonic()-start<10:
            page.wait_for_timeout(250)
            status=page.evaluate('streamStudio.stats()')
            if status['camera']==status['mic']=='error':
                break
        report['during']=status
        report['seconds']=round(time.monotonic()-start,2)
        report['status']=[page.inner_text('span#videoState'),page.inner_text('span#audioState')]
    finally:
        try:
            report['tracks']=page.evaluate('endProbe()')
            page.wait_for_timeout(250)
            report['after']=page.evaluate('streamStudio.stats()')
        finally:
            context.close()
    return report


def run(html, real=False):
    flags=[] if real else ['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']
    data=html.read_bytes()
    with local_page(data) as origin,sync_playwright() as api,api.chromium.launch(channel='chrome',args=flags) as browser:
        report=probe(browser,origin)
        report.update(source='real' if real else 'synthetic',chrome=browser.version,sha256=hashlib.sha256(data).hexdigest())
    return report


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('html',type=Path)
    parser.add_argument('--real',action='store_true',help='已经获准时，短暂启用本机真实摄像头和麦克风')
    args=parser.parse_args()
    print(json.dumps(run(args.html,args.real),ensure_ascii=False,indent=2))
