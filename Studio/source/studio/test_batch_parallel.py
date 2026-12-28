"""同一原稿在同步与线程运行库的逐帧数值、事件及完整画布对照。"""
import argparse
import hashlib
import json
import subprocess
import tempfile
from pathlib import Path

from benchmark_batch import build_sdk, FLAGS, HERE, sync_playwright
from test_batch_browser import ACTION, STEPS


CHECK = """async ([steps,n,workers])=>{
""" + ACTION + """
  const {model,actors,createBatch,createParallelBatch,gridCell}=svgLive2D;
  document.getElementById('toggle').click();
  actors.splice(0).forEach(a=>a.dispose());
  const host=document.getElementById('stage');
  host.style.cssText='position:fixed;inset:0;height:100vh;width:100vw';
  const a=await createBatch(model,{host}),pool=new Set(),post=Worker.prototype.postMessage;
  let b;
  Worker.prototype.postMessage=function(...args){pool.add(this);return post.apply(this,args);};
  try{b=await createParallelBatch(model,{host,workers});}
  finally{Worker.prototype.postMessage=post;}
  if(pool.size!==workers)throw Error('未捕获全部工作线程');
  for(const stage of [a,b])stage.canvas.style.cssText='position:absolute;inset:0;width:100%;height:100%;display:block';
  const events=[[],[]],pairs=[];
  function add(i){
    const options=j=>({rect:gridCell(i,n),onEvent:e=>events[j].push([i,e])});
    const actors=[a.add(options(0)),b.add(options(1))];
    for(const actor of actors)actor.seek(i*model.animation.duration/n);
    pairs.push(actors);
  }
  for(let i=0;i<n;i++)add(i);
  function same(key,A,B){
    if(JSON.stringify(A)!==JSON.stringify(B))throw Error(key+' 不同，帧 '+frames+' '+JSON.stringify([A,B]).slice(0,140));
  }
  function pixels(batch){
    const g=batch.canvas.getContext('webgl2'),{width:w,height:h}=batch.stats;
    const rgba=new Uint8Array(w*h*4);
    g.readPixels(0,0,w,h,g.RGBA,g.UNSIGNED_BYTE,rgba);
    if(g.getError()!==g.NO_ERROR)throw Error('GL 错误');
    return rgba;
  }
  let peak=0,frames=0,comparisons=0,visible=0;
  async function frame(dt,action){
    for(const [x,y] of pairs){
      control(x,action);control(y,action);
      x.update(dt);
    }
    const current=await b.update(dt),expected=a.render();
    same('事件',events[0],events[1]);
    for(const k of ['width','height','count','vertices','triangles','drawCalls','textureBytes'])
      same(k,current[k],expected[k]);
    for(const [x,y] of pairs){
      const left=x.observe(),right=y.observe();
      same('时钟',[x.time,x.elapsed],[y.time,y.elapsed]);
      for(const k of ['pose','materials','gaze','physics','landmarks','rootError','tipTravel'])
        same(k,left[k],right[k]);
      for(const k of ['activeBones','bones','slots','slotTints','outfitStack','attachments','orders','folded'])
        same(k,left.modeling[k],right.modeling[k]);
      for(const id of Object.keys(left.modeling.attachments))
        same('屏幕挂点',x.attachment(id,{screen:true}),y.attachment(id,{screen:true}));
      comparisons++;
    }
    const cpu=pixels(a),parallel=pixels(b);
    for(let i=0;i<cpu.length;i++){
      peak=Math.max(peak,Math.abs(cpu[i]-parallel[i]));
      if(cpu[i])visible++;
    }
    if(peak)throw Error('通道误差 '+peak+'，帧 '+frames);
    frames++;
  }
  for(const step of steps)await frame(...step);
  pairs.shift().forEach(actor=>actor.dispose());
  await frame(.083,'');
  add(0);
  await frame(.17,'');
  if(!visible)throw Error('整段画布为空');
  const pending=b.update(.025);
  await b.update(.01).then(()=>{throw Error('并发重入未拒绝')},e=>{
    if(!e.message.includes('上一帧'))throw e;
  });
  await pending;
  a.update(.025);
  same('恢复前显存',a.stats.textureBytes,b.stats.textureBytes);
  const stages=[a,b],ext=stages.map(t=>t.canvas.getContext('webgl2').getExtension('WEBGL_lose_context'));
  const once=name=>Promise.all(stages.map(t=>new Promise(resolve=>t.canvas.addEventListener(name,resolve,{once:true}))));
  const lost=once('webglcontextlost');ext.forEach(e=>e.loseContext());await lost;
  if(!a.update(0).contextLost||!(await b.update(0)).contextLost)throw Error('丢失时仍在绘制');
  await new Promise(requestAnimationFrame);
  // Transfer the recycled frame, but delay replies until both canvases have
  // redrawn the last committed frame on their restored contexts.
  let resume;
  const gate=new Promise(resolve=>resume=resolve),handlers=new Map();
  for(const w of pool){
    const handler=w.onmessage;handlers.set(w,handler);
    w.onmessage=e=>gate.then(()=>handler.call(w,e));
  }
  const inFlight=b.update(.013);
  const ready=Promise.all(stages.map(t=>new Promise((resolve,reject)=>{
    t.canvas.addEventListener('webglcontextrestored',()=>{
      try{resolve(pixels(t));}catch(e){reject(e);}
    },{once:true});
  })));
  ext.forEach(e=>e.restoreContext());
  const [left,right]=await ready;
  if(left.length!==right.length||left.some((v,i)=>v!==right[i]))throw Error('恢复时上一帧坐标已丢失');
  for(const [w,handler] of handlers)w.onmessage=handler;
  resume();await inFlight;a.update(.013);
  same('恢复后显存',a.stats.textureBytes,b.stats.textureBytes);
  await frame(.025,'');
  const stopping=b.update(.016);
  a.dispose();b.dispose();
  await stopping.then(()=>{throw Error('中途退出仍有帧')},()=>{});
  if(host.childElementCount)throw Error('画布残留');
  return {count:n,workers,comparisons,frames,peak,visible,events:events[0].length};
}"""


def check(args):
    flags = FLAGS if args.software else [f for f in FLAGS if f != '--disable-gpu']
    with tempfile.TemporaryDirectory() as directory, sync_playwright() as api:
        tmp = Path(directory)
        with api.chromium.launch(channel='chrome', args=flags) as browser:
            result = dict(chrome=browser.version, software=args.software, reports=[])
            args.output.parent.mkdir(parents=True, exist_ok=True)
            for name in (['project'] if args.project else args.fixtures):
                if args.project:
                    subprocess.run(['node', HERE/'cli.mjs', 'sdk', args.project, tmp/'sdk'],
                                   check=True, stdout=subprocess.DEVNULL)
                    html = tmp/'sdk'/'index.html'
                    digest = hashlib.sha256(args.project.read_bytes()).hexdigest()
                    steps = [(0, '')]+[(d, '') for d in (.17, .42, .51, 1.19, 2.4, .125, .75)]
                else:
                    html, digest = build_sdk(tmp, name)
                    steps = STEPS[name]
                for n in args.counts:
                    page = browser.new_page(viewport=dict(width=536, height=318))
                    page.goto(html.as_uri())
                    page.wait_for_function('!!window.svgLive2D')
                    try:
                        report = page.evaluate(CHECK, [steps, n, args.workers])
                    except Exception:
                        print('failed', name, n, flush=True)
                        raise
                    page.close()
                    print(name, n, report['frames'], report['comparisons'], report['peak'], flush=True)
                    result['reports'].append(dict(name=name, sha256=digest, **report))
                    args.output.write_text(json.dumps(result,indent=2), encoding='utf8', newline='\n')


if __name__ == '__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output',type=Path)
    parser.add_argument('--software',action='store_true')
    parser.add_argument('--workers',type=int,default=3)
    parser.add_argument('--counts',type=int,nargs='+',default=[4])
    parser.add_argument('--project',type=Path)
    parser.add_argument('--fixtures',nargs='+',choices=STEPS,default=list(STEPS))
    check(parser.parse_args())
