"""用固定的 Y4M 文件和 Chrome 的虚拟声卡测试直播。无真实设备入口。"""
import argparse
import hashlib
import json
import time
from pathlib import Path

from playwright.sync_api import sync_playwright
from stream_device_probe import local_page
from test_stream_endurance import await_signal

# Test the values visible to the operator. Keep window aggregates only.
OBSERVE = """(()=>{
  const devices=navigator.mediaDevices,open=devices.getUserMedia.bind(devices),tracks=[];
  devices.getUserMedia=async options=>{
    const stream=await open(options);
    tracks.push(...stream.getTracks());
    return stream;
  };
  window.unplug=()=>{
    for(const track of tracks)if(track.readyState==='live'){
      track.stop();track.dispatchEvent(new Event('ended'));
    }
  };
  window.trackState=()=>tracks.map(t=>[t.kind,t.readyState]);
  window.startMeter=()=>{
    const readings=Object.fromEntries(['yaw','blink','mouth'].map(k=>
      [k,document.querySelector('[data-reading='+k+']')]));
    const read=()=>Object.fromEntries(Object.entries(readings).map(([k,node])=>[k,Number(node.textContent)]));
    window.neutralError=()=>Math.max(...Object.values(read()).map(Math.abs));
    let windowData,previous,tracked=streamStudio.stats().tracked,lostAt;
    const intervals=[],slow=[];
    if(PerformanceObserver.supportedEntryTypes.includes('long-animation-frame')){
      const observer=new PerformanceObserver(list=>{
        for(const e of list.getEntries())slow.push({start:e.startTime,ms:e.duration,blocking:e.blockingDuration,
          scripts:e.scripts.reduce((s,r)=>s+r.duration,0)});
      });
      observer.observe({type:'long-animation-frame'});
    }
    window.cut=()=>{
      const data=windowData;
      if(data){
        intervals.sort((a,b)=>a-b);
        data.p95=intervals[Math.max(0,Math.ceil(intervals.length*.95)-1)];
        intervals.length=0;
        data.slow=slow.splice(0);
      }
      windowData={samples:0,longFrames:0,maxFrameMs:0,losses:0,recovered:0,maxGapMs:0,range:{}};
      return data;
    };
    window.cut();
    function sample(t){
      if(previous!=null){
        intervals.push(t-previous);
        if(t-previous>1000/30)windowData.longFrames++;
        if(t-previous>windowData.maxFrameMs){windowData.maxFrameMs=t-previous;windowData.slowestAt=t;}
      }
      previous=t;
      const now=streamStudio.stats().tracked;
      if(now===tracked){
        if(lostAt==null){lostAt=t;windowData.losses++;}
        windowData.maxGapMs=Math.max(windowData.maxGapMs,t-lostAt);
      }else if(lostAt!=null){
        windowData.recovered++;lostAt=null;
      }
      tracked=now;
      for(const [key,value] of Object.entries(read())){
        const [low,high]=windowData.range[key]??[value,value];
        windowData.range[key]=[Math.min(low,value),Math.max(high,value)];
      }
      windowData.samples++;
      requestAnimationFrame(sample);
    }
    requestAnimationFrame(sample);
  };
})();"""


def connect(page):
    both=page.evaluate("streamStudio.stats().both")
    page.click('#camera')
    page.click('#mic')
    await_signal(page,f"streamStudio.stats().both>{both+12}&&streamStudio.stats().audible>0",timeout=30000)


def measure(page, seconds):
    page.click('#channels summary')
    connect(page)
    page.click('#center')
    await_signal(page,"document.getElementById('signal').textContent==='校准中'")
    await_signal(page,"document.getElementById('signal').textContent==='面部跟随'&&document.getElementById('center').disabled===false")
    page.evaluate('startMeter()')
    start=time.monotonic()
    report={'before':page.evaluate('streamStudio.stats()'),'windows':[]}
    while True:
        left=seconds-(time.monotonic()-start)
        if left<=.05:
            break
        page.wait_for_timeout(1000*(60 if left>=75 else left))
        data=page.evaluate('cut()')
        state=page.evaluate('streamStudio.stats()')
        data.update(seconds=round(time.monotonic()-start,3),faceFrames=state['faceFrames'],
                    micReads=state['micReads'],both=state['both'],audible=state['audible'])
        report['windows'].append(data)
        print(data,flush=True)
    report['measured']=time.monotonic()-start
    report['end']=page.evaluate("streamStudio.stats()")
    # If the 600 s boundary falls on a shot without a visible face, wait for
    # the next valid signal before simulating an unplug. Keep both intervals separate.
    before=report['end']['both']
    await_signal(page,f"streamStudio.stats().both>{before+3}")
    report['afterWindow']=page.evaluate("cut()")
    page.evaluate("unplug()")
    await_signal(page,"streamStudio.stats().camera==='disconnected'&&streamStudio.stats().mic==='disconnected'")
    page.wait_for_timeout(1800)
    report['neutralError']=page.evaluate("neutralError()")
    connect(page)
    report['reconnected']=page.evaluate("streamStudio.stats()")
    page.click('#stop')
    report.update(final=page.evaluate("streamStudio.stats()"),tracks=page.evaluate("trackState()"))
    return report


def verify(report):
    assert not report['errors'],report['errors']
    assert report['final']['camera']==report['final']['mic']=='off'
    assert report['neutralError']<.01,report['neutralError']
    assert report['reconnected']['faceFrames']>report['end']['faceFrames']
    assert report['reconnected']['micReads']>report['end']['micReads']
    assert sorted(report['tracks'])==[['audio','ended']]*2+[['video','ended']]*2
    assert report['measured']>=report['requested']-.05
    if report['continuous']:
        frames=report['end']['animationFrames']-report['before']['animationFrames']
        both=report['end']['both']-report['before']['both']
        assert frames>20*report['requested'] and both>=frames*.99,(both,frames)
    else:
        intervals=[*report['windows'],report['afterWindow']]
        assert sum(s['losses'] for s in intervals)==sum(s['recovered'] for s in intervals)>0, '仍有未恢复的丢失信号'
    prev=report['before']
    for data in report['windows']:
        assert all(data[k]>prev[k] for k in ['faceFrames','micReads','both','audible'])
        for k,(lo,hi) in data['range'].items():
            assert hi-lo>.05,(k,lo,hi)
        prev=data


def run(html, clip, seconds, result, continuous):
    if not clip.is_file() or clip.suffix.lower()!='.y4m' or seconds<10:
        raise ValueError('需要 Y4M 测试文件，至少验证 10 秒')
    flags=['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream',
           '--disable-background-timer-throttling','--disable-renderer-backgrounding',
           '--use-file-for-fake-video-capture='+str(clip.resolve())]
    content=html.read_bytes()
    errors=[]
    with local_page(content) as origin,sync_playwright() as api,api.chromium.launch(channel='chrome',args=flags) as browser:
        page=browser.new_page(accept_downloads=False,service_workers='block')
        page.route('**/*',lambda req:req.continue_() if req.request.url==origin+'/stream' else req.abort())
        page.on('pageerror',lambda e:errors.append(str(e)[:200]))
        page.add_init_script(OBSERVE)
        try:
            page.goto(origin+'/stream')
            await_signal(page,"window.streamStudio?.stats().animationFrames>4")
            report=measure(page,seconds)
        finally:
            page.evaluate('window.streamStudio?.stop()')
        with clip.open('rb') as video:
            digest=hashlib.file_digest(video,'sha256').hexdigest()
        report.update(requested=seconds,continuous=continuous,chrome=browser.version,errors=errors,videoSHA256=digest,
                      source='file-video + synthetic-audio',htmlSHA256=hashlib.sha256(content).hexdigest())
        result.write_text(json.dumps(report,indent=2)+'\n',encoding='utf8',newline='\n')
    verify(report)


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('html',type=Path)
    parser.add_argument('clip',type=Path)
    parser.add_argument('result',type=Path)
    parser.add_argument('--seconds',type=float,default=600)
    parser.add_argument('--continuous',action='store_true',help='要求双输入帧占比至少 99%%，默认检查丢脸后恢复')
    args=parser.parse_args()
    run(args.html,args.clip,args.seconds,args.result,args.continuous)
