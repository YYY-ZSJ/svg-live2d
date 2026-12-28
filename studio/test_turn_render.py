"""断网扫过整圈，量化相邻帧、绘序切换、循环接点的实际颜色和覆盖率变化。"""
import argparse
import json
import subprocess
import tempfile
from pathlib import Path

from benchmark_batch import FLAGS, sync_playwright
from observe import HERE

RUN = """()=>{
  const {actor,seek,model}=svgLive2D,canvas=document.querySelector('#stage canvas');
  const gl=canvas.getContext('webgl2'),{width,height}=canvas;
  const frame=()=>new Uint8Array(width*height*4),cur=frame(),prev=frame(),first=frame();
  function grab(deg,pixels){
    seek(deg/360*model.animation.duration);
    const {modeling,pose}=actor.observe();
    if(Object.keys(modeling.folded).length)throw Error('翻面 '+deg);
    if(Math.abs(pose.turn-deg)%360>.0001)throw Error('转身角度 '+deg+' → '+pose.turn);
    gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
    if(gl.getError()!==gl.NO_ERROR)throw Error('WebGL '+deg);
  }
  function compare(a,b,at){
    let sum=0,large=0,alpha=0;
    for(let i=0;i<a.length;i+=4){
      const r=Math.abs(a[i]-b[i]),g=Math.abs(a[i+1]-b[i+1]);
      const z=Math.abs(a[i+2]-b[i+2]),w=Math.abs(a[i+3]-b[i+3]);
      sum+=r+g+z+w;
      if(Math.max(r,g,z,w)>48)large++;
      if(w>48)alpha++;
    }
    return {at,mae:sum/a.length,large,alpha};
  }
  grab(0,first);prev.set(first);
  if(!first.some(x=>x))throw Error('画面为空');
  const steps=[];
  for(let i=1;i<=360;i++){
    grab(i,cur);steps.push(compare(prev,cur,i));prev.set(cur);
  }
  const seam=compare(cur,first,360);
  const cuts=model.rig.orders.flatMap(r=>r.stops).map(({at})=>{
    grab(at-.001,prev);grab(at+.001,cur);return compare(prev,cur,at);
  });
  return {width,height,steps,cuts,seam};
}"""


def sweep(out, software):
    flags = FLAGS if software else [f for f in FLAGS if f != '--disable-gpu']
    with tempfile.TemporaryDirectory() as folder, sync_playwright() as api:
        html = Path(folder) / 'turn.html'
        subprocess.run(['node', '--input-type=module', '-e', """
          import {pack} from './storage.mjs';
          import {turn} from './example-turn.mjs';
          import fs from 'node:fs';
          fs.writeFileSync(process.argv[1],pack(turn(),'release'));
        """, html], cwd=HERE, check=True)
        with api.chromium.launch(channel='chrome', args=flags) as browser:
            page = browser.new_page(viewport={'width':480,'height':548})
            page.context.set_offline(True)
            page.goto(html.as_uri()+'?clean=1&autoplay=0&render=webgl')
            page.wait_for_function('!!window.svgLive2D')
            result = page.evaluate(RUN)
            result.update(chrome=browser.version,software=software)
    out.parent.mkdir(exist_ok=True,parents=True)
    out.write_text(json.dumps(result,indent=2)+'\n',encoding='utf8',newline='\n')
    print('seam',result['seam'],'cuts',result['cuts'])
    print('steps',sorted(result['steps'], key=lambda x:-x['mae'])[:4])
    assert result['seam']['mae']==0
    assert len(result['cuts'])==4
    assert all(c['mae']<.03 and c['large']==0 for c in result['cuts']),result['cuts']
    assert max(s['mae'] for s in result['steps'])<4


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output',type=Path)
    parser.add_argument('--software',action='store_true')
    args=parser.parse_args()
    sweep(args.output,args.software)
