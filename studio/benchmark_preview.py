"""在实际编辑器前台窗口测 WebGL 回放，停表后由 SVG 独立定位抽查姿态。"""
import argparse
import hashlib
import json
import os
import platform
import tempfile
from pathlib import Path

from benchmark_batch import FLAGS, FPS, peak_working_set
from observe import open_page, pack, sync_playwright

PLAY = """async ([seconds,fps])=>{
  const next=()=>new Promise(requestAnimationFrame),now=()=>performance.now();
  const canvas=document.querySelector('#playbackCanvas canvas'),gl=canvas.getContext('webgl2');
  const info=gl.getExtension('WEBGL_debug_renderer_info'),samples=gl.getParameter(gl.SAMPLES);
  const adapter=info&&gl.getParameter(info.UNMASKED_RENDERER_WEBGL);
  const d=studio.snapshot().animation.duration,frames=[],checks=[];
  const inspect=()=>{
    const {pose,modeling}=studio.observe();
    return {pose,bones:modeling.bones,solved:modeling.solvedBones??{}};
  };
  let glErrors=0,hiddenFrames=0;
  studio.seek(0);studio.play({from:0,until:d,includeStart:true});
  try{
    for(let i=0;i<30;i++)await next();
    const start=now(),initial=studio.rendererState();
    let last=start,checkAt=start;
    do{
      await next();
      const t=now(),state=studio.rendererState();
      if(!state.active)throw Error(state.issue||'预览已经停止');
      frames.push(t-last);last=t;
      if(document.hidden)hiddenFrames++;
      if(t>=checkAt){
        checks.push({time:state.time,frame:inspect()});checkAt=t+5000;
        if(gl.getError()!==gl.NO_ERROR)glErrors++;
      }
    }while(last-start<seconds*1000);
    const elapsed=(last-start)/1000,end=studio.rendererState();
    if(end.frames-initial.frames!==frames.length)throw Error('回调与绘制帧数不符');
    const before=now();studio.pause();const pauseMs=now()-before;
    // DOM completion and a full browser paint opportunity are different boundaries.
    await next();await next();const pauseTwoFramesMs=now()-before;
    const peak=(a,b)=>Math.max(0,...Object.keys(a).map(k=>Array.isArray(a[k])?peak(a[k],b[k]):Math.abs(a[k]-b[k])));
    let maxPoseDifference=0,maxMatrixDifference=0;
    for(const {time,frame} of checks){
      studio.seek(time);
      const ref=inspect();
      maxPoseDifference=Math.max(maxPoseDifference,peak(frame.pose,ref.pose));
      for(const key of ['bones','solved'])maxMatrixDifference=Math.max(maxMatrixDifference,peak(frame[key],ref[key]));
    }
    if(!Number.isFinite(maxPoseDifference+maxMatrixDifference))throw Error('对照缺少骨或参数');
    frames.sort((a,b)=>a-b);
    const quantile=p=>frames[Math.ceil(frames.length*p)-1],budget=1000/fps;
    return {adapter,samples,seconds:elapsed,frames:frames.length,meanFps:frames.length/elapsed,
      p50Ms:quantile(.5),p95Ms:quantile(.95),p99Ms:quantile(.99),maxMs:frames.at(-1),
      overBudget:frames.filter(ms=>ms>budget).length,budgetMet:quantile(.95)<=budget,
      glErrors,hiddenFrames,comparisonCount:checks.length,maxPoseDifference,maxMatrixDifference,pauseMs,pauseTwoFramesMs,stats:end.stats};
  }finally{studio.pause();}
}"""


def run(args):
    flags = [f for f in FLAGS if args.software or f != '--disable-gpu'] + ['--mute-audio']
    chrome = dict(executable_path=os.environ['CHROME']) if os.getenv('CHROME') else dict(channel='chrome')
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, api.chromium.launch(**chrome, args=flags) as browser:
        html = Path(tmp) / 'preview.html'
        pack(args.project, html, 'editor')
        cdp = browser.new_browser_cdp_session()
        gpu = cdp.send("SystemInfo.getInfo")["gpu"]["featureStatus"]
        page = open_page(browser, html, args.size, capture=args.stage)
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)[:120]))
        page.context.set_offline(True)
        page.bring_to_front()
        state = page.evaluate('studio.setAcceleration(true)')
        if not state['ready']:
            raise RuntimeError(state['issue'])
        seq = page.evaluate("n=>studio.benchmark({renderer:'webgl',frames:n})", args.frames)
        replay = page.evaluate(PLAY, [args.seconds, FPS])
        if errors:
            raise RuntimeError(errors)
        return dict(modelSHA256=hashlib.sha256(args.project.read_bytes()).hexdigest(),
                    editorSHA256=hashlib.sha256(html.read_bytes()).hexdigest(), chrome=browser.version,
                    features={k:gpu.get(k) for k in ['webgl', 'gpu_compositing', 'rasterization']},
                    os=platform.platform(), cpu=platform.processor(), flags=flags, size=args.size,
                    fullViewport=args.stage, fps=FPS, compileMs=state['compileMs'], seek=seq, replay=replay,
                    processPeakBytes=peak_working_set(cdp))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('project', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--seconds', type=float, default=300)
    parser.add_argument('--frames', type=int, default=240)
    parser.add_argument('--size', nargs=2, type=int, default=[1600, 1000])
    parser.add_argument('--stage', action='store_true', help='舞台占满视口，保留编辑器回调')
    parser.add_argument('--software', action='store_true')
    args = parser.parse_args()
    if not 0 < args.seconds <= 86400 or not 2 <= args.frames <= 10000 or min(args.size) < 1:
        parser.error('请核对测量时长、抽样帧数和窗口尺寸')
    report = run(args)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2)+'\n', encoding='utf8', newline='\n')
    replay = report['replay']
    print({k: replay[k] for k in ['adapter', 'frames', 'seconds', 'meanFps', 'p95Ms', 'maxMatrixDifference', 'maxPoseDifference']})
    if replay['glErrors'] or replay['hiddenFrames'] or max(replay['maxMatrixDifference'], replay['maxPoseDifference']) > 1e-7:
        raise SystemExit('播放实测或 SVG 重放校验失败')
