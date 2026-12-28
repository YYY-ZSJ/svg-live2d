"""同份只读模型分别在 SVG 和 WebGL 2 上批量创建、穿戴、动作、打断与释放。"""
import argparse
import json
import os
import tempfile
from pathlib import Path

from benchmark_batch import build_sdk, FLAGS, sync_playwright

CYCLE = """async ([kind,rounds])=>{
  const {createInstance,createBatch,createParallelBatch,model,gridCell}=svgLive2D;
  const host=document.createElement('div');
  host.style.cssText='width:760px;height:360px;display:grid;grid-template-columns:repeat(5,1fr);grid-auto-rows:1fr';
  document.body.append(host);
  const refs=window.watch=[],events=[];
  const parallel=kind==='parallel';
  const stage=parallel?await createParallelBatch(model,{host,scale:1}):kind==='webgl'?await createBatch(model,{host,scale:1}):null;
  if(stage)refs.push(new WeakRef(stage),new WeakRef(stage.canvas));
  const count=10;
  for(let pass=0;pass<rounds;pass++){
    const actors=Array.from({length:count},(_,i)=>{
      const onEvent=e=>{if(e.name==='hit')events.push(i);};
      return stage?stage.add({rect:gridCell(i,count),onEvent}):createInstance(model,{host,onEvent});
    });
    const index=pass%count,a=actors[index];
    a.wear(['crimson']);a.input('pad',{stride:2.15});
    a.play(1,'slash');
    if(stage)await stage.update(.32);else actors.forEach(b=>b.update(.32));
    a.play(1,'hurt',{mix:.08});
    if(stage)await stage.update(.04);else actors.forEach(b=>b.update(.04));
    for(const [i,b] of actors.entries()){
      const {pose,modeling}=b.observe();
      if((Math.abs(pose.stride-2.15)<1e-8)!==(i===index)||modeling.activeBones.includes('cloth1')!==(i===index))
        throw Error('串用实例 '+i);
      refs.push(new WeakRef(b));
      if(b.svg)refs.push(new WeakRef(b.svg),new WeakRef(b.svg.getRootNode().host));
      b.dispose();b.dispose();
    }
    if(stage?(await stage.update(0)).count!==0:host.childElementCount!==0)throw Error('销毁残留');
    if(events[pass]!==index||events.length!==pass+1)throw Error('串用事件');
  }
  stage?.dispose();
  if(host.childElementCount!==0)throw Error('画布残留');
  refs.push(new WeakRef(host));host.remove();
  return {instances:count*rounds,events:events.length,tracked:refs.length};
}"""


def checkpoint(page, cdp):
    for _ in range(2):
        page.evaluate("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r())))")
        page.request_gc()
    heap = cdp.send("Runtime.getHeapUsage")
    return dict(cdp.send("Memory.getDOMCounters"), usedHeap=heap["usedSize"],
                buffers=heap.get("backingStorageSize"), live=page.evaluate("watch.filter(r=>r.deref()).length"))


def measure(browser, html, kind, groups, rounds):
    page = browser.new_page(viewport={"width": 960, "height": 640}, offline=True)
    page.goto(html.as_uri())
    page.wait_for_function("!!window.svgLive2D")
    page.locator("#toggle").click()
    page.evaluate("svgLive2D.actors.splice(0).forEach(a=>a.dispose());document.body.replaceChildren()")
    errors = []
    page.on("pageerror", lambda err: errors.append(str(err)[:100]))
    cdp = page.context.new_cdp_session(page)
    page.evaluate("window.runCycle = " + CYCLE + ";void 0")
    rows = []
    for _ in range(groups):
        sample = page.evaluate("args=>runCycle(args)", [kind, rounds])
        sample.update(checkpoint(page, cdp))
        rows.append(sample)
        assert not sample["live"] and not errors, (kind, sample, errors)
    page.close()
    return rows


def run(args):
    flags = FLAGS if args.software else [f for f in FLAGS if f != "--disable-gpu"]
    chrome = dict(executable_path=os.environ["CHROME"]) if os.getenv("CHROME") else dict(channel="chrome")
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api:
        html, digest = build_sdk(Path(tmp), "game")
        with api.chromium.launch(**chrome, args=flags) as browser:
            data = dict(chrome=browser.version, software=args.software, sha256=digest)
            for backend in ["svg", "webgl", "parallel"]:
                rows = measure(browser, html, backend, args.groups, args.rounds)
                data[backend] = rows
                print(backend, sum(r["instances"] for r in rows), "instances", rows[0], rows[-1], flush=True)
            args.output.parent.mkdir(exist_ok=True, parents=True)
            args.output.write_text(json.dumps(data, indent=2) + "\n", encoding="utf8", newline="\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--software", action="store_true")
    parser.add_argument("--groups", type=int, default=10)
    parser.add_argument("--rounds", type=int, default=5)
    run(parser.parse_args())
