"""在 Phaser 独立包中运行三人试场。墙钟计帧，按角色时钟打断或完成挥剑。"""
import argparse
import hashlib
import json
from pathlib import Path

from benchmark_batch import FLAGS, sync_playwright

MEASURE = r"""async duration=>{
  const {pool,scene}=scoutView,gl=scene.game.renderer.gl,ext=gl?.getExtension('WEBGL_debug_renderer_info');
  const frame=()=>new Promise(r=>requestAnimationFrame(r)),now=()=>performance.now();
  const click=id=>document.getElementById(id).click();
  const hits=()=>Number(document.querySelector('output').textContent.match(/\d+/)[0]);
  const memory=()=>performance.memory?.usedJSHeapSize??0;
  const state={cycles:0,interrupted:0,completed:0,draws:0,errors:0,maxHeap:memory()};
  const samples=[],begin=now();
  let last=begin,previous=scout.elapsed,attack,interrupted=false,initial=hits();
  do{
    await frame();
    const t=now(),dt=t-last;last=t;samples.push(dt);
    if(scout.elapsed<previous||pool.count!==3)throw Error('实例数或时钟异常');
    previous=scout.elapsed;
    if(attack===undefined&&t-begin<duration*1000){
      click('cape');click('blade');click('slash');
      attack=previous;interrupted=false;initial=hits();
    }
    const age=previous-attack;
    if(state.cycles%2&&!interrupted&&age>=.13&&age<.31){click('hurt');interrupted=true;}
    if(age>=.90){
      if(hits()-initial!==(interrupted?0:1))throw Error('命中数异常 '+state.cycles);
      state.cycles++;
      if(interrupted)state.interrupted++;else state.completed++;
      attack=undefined;
    }
    if(samples.length%60===0){
      if(gl&&gl.getError()!==gl.NO_ERROR)state.errors++;
      const pos=scout.attachment('blade',{screen:true});
      if(!pos?.point.every(Number.isFinite))throw Error('丢失剑尖');
      state.maxHeap=Math.max(state.maxHeap,memory());
    }
    state.draws=Math.max(state.draws,pool.stats.drawCalls);
  }while(last-begin<duration*1000||attack!==undefined);
  const n=samples.length,ms=last-begin;
  samples.sort((a,b)=>a-b);
  const pct=q=>samples[Math.ceil(q*n)-1];
  return {...state,frames:n,seconds:ms/1000,fps:n*1000/ms,p50:pct(.5),p95:pct(.95),p99:pct(.99),max:pct(1),
    over33:samples.filter(v=>v>1000/30).length,adapter:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'canvas',
    stats:pool.stats,hits:hits(),endHeap:memory()};
}"""


def run(args):
    errors=[]
    flags=[f for f in FLAGS if f!='--disable-gpu']
    with sync_playwright() as api, api.chromium.launch(channel='chrome',args=flags) as browser:
        page=browser.new_page(viewport={'width':1280,'height':800},offline=True,device_scale_factor=1)
        page.on('pageerror',lambda e:errors.append(str(e)[:240]))
        page.goto(args.html.resolve().as_uri())
        page.wait_for_function('!!window.scoutView')
        page.click('#allies')
        page.wait_for_function('scoutView.pool.stats.count===3')
        report=page.evaluate(MEASURE,args.seconds)
        report.update(chrome=browser.version,htmlSHA256=hashlib.sha256(args.html.read_bytes()).hexdigest(),pageErrors=errors)
        args.output.parent.mkdir(exist_ok=True,parents=True)
        args.output.write_text(json.dumps(report,indent=2),encoding='utf8',newline='\n')
        print(json.dumps(report))
        assert not errors and not report['errors'] and report['hits']==report['completed']


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('html',type=Path)
    parser.add_argument('output',type=Path)
    parser.add_argument('--seconds',type=float,default=300)
    run(parser.parse_args())
