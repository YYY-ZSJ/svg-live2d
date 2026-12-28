"""在固定 Chrome 软件渲染环境中测量 Web SDK。计时包含实际帧间隔，另报 JS 求值与布局耗时。"""
import argparse
import hashlib
import json
import os
import platform
import subprocess
import tempfile
from pathlib import Path

from observe import HERE, CHROME_FLAGS, sync_playwright

FLAGS = [*CHROME_FLAGS, '--enable-precise-memory-info']
SIZE = (1280, 720)
FPS = 30
MEASURE = """async ([count, duration, fps])=>{
  const {actors,model}=window.svgLive2D;
  const next=()=>new Promise(resolve=>requestAnimationFrame(resolve));
  const host=document.querySelector('#stage'),control=document.querySelector('#count');
  const now=()=>performance.now(), heap=()=>performance.memory?.usedJSHeapSize??null;
  const reset=n=>{control.value=String(n);control.dispatchEvent(new Event('change'));};
  document.querySelector('#toggle').click();
  const begin=now();reset(count);
  const render=dt=>{
    for(const a of actors)a.update(dt);
    host.getBoundingClientRect();
  };
  render(0);await next();await next();
  const firstMs=now()-begin,intervals=[],cpu=[],start=now();
  let last=start,peak=heap(),maxError=0;
  do{
    await next();
    const t=now(),elapsed=(t-last)/1000;
    intervals.push(t-last);last=t;
    render(elapsed);cpu.push(now()-t);
    if(cpu.length%30===0){
      if(peak!==null)peak=Math.max(peak,heap());
      const a=actors[0].observe().modeling,b=actors.at(-1).observe().modeling;
      for(const [id,m] of Object.entries(a.bones))
        maxError=Math.max(maxError,...m.map((v,i)=>Math.abs(v-b.bones[id][i])));
    }
  }while(now()-start<duration*1000);
  const seconds=(now()-start)/1000;
  const p95=a=>a.sort((x,y)=>x-y)[Math.ceil(.95*a.length)-1];
  const p95Ms=p95(intervals),p95UpdateMs=p95(cpu);
  const nodes=actors.reduce((n,a)=>n+a.svg.querySelectorAll('*').length,0);
  actors.splice(0).forEach(a=>a.dispose());
  if(host.childElementCount)throw Error('宿主有残留节点');
  const reload=now();reset(count);render(0);
  const reloadMs=now()-reload;
  actors.splice(0).forEach(a=>a.dispose());
  return {count,seconds,firstMs,frames:cpu.length,meanFps:cpu.length/seconds,p95Ms,p95UpdateMs,
    budgetMet:p95Ms<=1000/fps,peakJSBytes:peak,svgNodes:nodes,maxMatrixDifference:maxError,
    reloadMs,remainingNodes:host.childElementCount};
}"""


def run(out, seconds, counts):
    out.parent.mkdir(parents=True, exist_ok=True)
    chrome = dict(executable_path=os.environ['CHROME']) if os.getenv('CHROME') else dict(channel='chrome')
    with tempfile.TemporaryDirectory() as folder, sync_playwright() as api, api.chromium.launch(**chrome, args=FLAGS) as browser:
        tmp = Path(folder)
        build = "import {modelingFixture} from './test_modeling_fixture.mjs';console.log(JSON.stringify(modelingFixture()))"
        raw = subprocess.check_output(["node", "--input-type=module", "-e", build], cwd=HERE)
        model = tmp / "fixture.json"
        model.write_bytes(raw)
        subprocess.run(["node", HERE / "cli.mjs", "sdk", model, tmp / "sdk"], check=True)
        html = tmp / "sdk/index.html"
        report = dict(chrome=browser.version, flags=FLAGS, os=platform.platform(),
                      cpu=os.getenv("PROCESSOR_IDENTIFIER", platform.processor()), size=SIZE, fps=FPS,
                      modelSHA256=hashlib.sha256(raw).hexdigest(), sdkHTML=hashlib.sha256(html.read_bytes()).hexdigest(),
                      samples=[])
        for count in counts:
            page = browser.new_page(viewport=dict(width=SIZE[0], height=SIZE[1]), device_scale_factor=1)
            page.goto(html.as_uri())
            page.wait_for_function("!!window.svgLive2D")
            result = page.evaluate(MEASURE, [count, seconds, FPS])
            page.close()
            report["samples"].append(result)
            out.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf8")
            print(result, flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--seconds", type=float, default=300)
    parser.add_argument("--counts", type=int, nargs="+", choices=[1, 10, 30], default=[1, 10, 30])
    args = parser.parse_args()
    run(args.output, args.seconds, args.counts)
