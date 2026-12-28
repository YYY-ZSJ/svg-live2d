"""在发行试场内并行输入注视、头转和口形，用同一份主轴复核每帧腿部。"""
import argparse
import json
import math
import time
from pathlib import Path

from benchmark_batch import FLAGS, sync_playwright

START = """async seconds=>{
  const {createInstance,loadModel}=await import('studio/web-runtime.mjs');
  const base=createInstance(loadModel(document.querySelector('#model').textContent));
  const start=scout.elapsed,began=performance.now(),output=document.querySelector('output');
  const view=document.getElementById('tip'),scene=scoutView.scene;
  const result={frames:0,playSeconds:0,wallSeconds:0,legError:0,tipError:0,stalls:0,reverse:0,
    minimum:{},maximum:{},actions:[],poses:[],initialHits:parseInt(output.textContent.match(/\\d+/)[0])};
  window.session=result;
  function press(id,t){
    document.getElementById(id).click();
    result.actions.push([id,+t.toFixed(3)]);
  }
  let previous=start,attack=null,cycle=0;
  function frame(){
    const elapsed=scout.elapsed,t=elapsed-start;
    if(elapsed<previous)result.reverse++;
    if(elapsed===previous)result.stalls++;
    previous=elapsed;
    const {pose,modeling}=scout.observe(),ref=base.seek(scout.time).modeling;
    for(const bone of ['front','rear'])for(const [i,x] of modeling.bones[bone].entries())
      result.legError=Math.max(result.legError,Math.abs(x-ref.bones[bone][i]));
    for(const id of ['breath','blink','gazeX','gazeY','yaw','open','joy']){
      result.minimum[id]=Math.min(pose[id],result.minimum[id]??Infinity);
      result.maximum[id]=Math.max(pose[id],result.maximum[id]??-Infinity);
    }
    const tip=scout.attachment('blade',{screen:true});
    if(tip&&!view.hidden)result.tipError=Math.max(result.tipError,
      Math.hypot(parseFloat(view.style.left)-tip.point[0],parseFloat(view.style.top)-tip.point[1]));
    result.frames++;result.playSeconds=t;result.wallSeconds=(performance.now()-began)/1000;
    if(t<seconds){
      scout.input('host',{open:.5+.48*Math.sin(12*t),yaw:Math.sin(t*3)},{timeout:.2,smoothing:.04,release:.08});
      if(attack===null&&t>cycle*2+.4&&t+.95<seconds){
        press('cape',t);press('blade',t);press('slash',t);attack=t;
      }
      if(attack!==null&&t-attack>=(cycle%2?.46:.12)){
        press('hurt',t);
        result.poses.push([modeling.slots.mantle,modeling.slots.weapon]);
        attack=null;cycle++;
      }
    }
    if(t>=seconds+2){
      result.hits=parseInt(output.textContent.match(/\\d+/)[0])-result.initialHits;
      result.rest={open:pose.open,yaw:pose.yaw,gazeX:pose.gazeX,gazeY:pose.gazeY};
      result.cycles=cycle;result.done=true;
      scene.events.off('postupdate',frame);base.dispose();
    }
  }
  scene.events.on('postupdate',frame);
}"""

CENTER = """()=>{
  const points=scout.attachment('helmet',{screen:true}).points;
  return [0,1].map(i=>points.reduce((s,p)=>s+p[i],0)/points.length);
}"""


def click_head(page):
    page.mouse.click(*page.evaluate(CENTER))
    page.wait_for_function("""()=>{
        const {pose,modeling}=scout.observe();
        return modeling.slots.mood==='laugh' && pose.joy>.85 && pose.blink<.08;
    }""", timeout=3000)


def probe(page, folder, engine):
    page.evaluate("document.querySelector('#game').style.scale='.8'")
    page.keyboard.press("f")
    click_head(page)
    page.screenshot(path=folder / (engine + "-smile.png"))
    page.keyboard.press("u")
    page.wait_for_function("!scout.attachment('blade') && document.querySelector('#tip').hidden")
    assert page.locator("#slash").is_disabled()
    page.screenshot(path=folder / (engine + "-empty.png"))
    page.keyboard.press("u")
    page.wait_for_function("!!scout.attachment('blade') && !document.querySelector('#tip').hidden")
    page.keyboard.press("v")
    page.wait_for_function("scout.observe().pose.open>.5")
    page.keyboard.press("v")
    page.wait_for_function("scout.observe().pose.open<.01")
    page.evaluate("document.querySelector('#game').style.scale=''")


def check(browser, args, engine):
    page = browser.new_page(offline=True, viewport={"width": 1120, "height": 820})
    errors = []
    page.on("pageerror", lambda err: errors.append(str(err)[:150]))
    page.goto(args.html.resolve().as_uri() + ("?renderer=svg" if engine == "svg" else "?engine=" + engine))
    page.wait_for_function("!!window.scoutView")
    status = page.locator("#mode").inner_text()
    assert engine in status.lower(), status
    assert page.evaluate("!!scoutView.pool?.stats.prebuilt") == (engine != "svg"), status
    probe(page, args.out, engine)
    page.evaluate(START, args.seconds)
    click_head(page)
    box = page.locator("#game").bounding_box()
    start = time.monotonic()
    while page.evaluate("session.playSeconds") < args.seconds:
        t = time.monotonic() - start
        assert t < 2 * args.seconds + 10, errors
        page.mouse.move(box["x"] + box["width"] * (.5 + .32 * math.sin(t * 2)),
                        box["y"] + box["height"] * (.5 + .35 * math.cos(t * 3)))
        page.wait_for_timeout(32)
    page.mouse.move(5, 5)
    page.wait_for_function("session.done", timeout=10000)
    result = page.evaluate("session")
    result["renderer"] = status
    page.close()
    print(engine, result["frames"], result["hits"], result["tipError"], result["legError"], flush=True)
    assert not errors, errors
    assert result["reverse"] == 0 and result["legError"] < 1e-7 and result["tipError"] < .01, result
    assert result["cycles"] >= 2 and result["hits"] == result["cycles"] // 2, result
    assert len(set(map(tuple, result["poses"]))) == 2, result
    for k, v in result["maximum"].items():
        assert v - result["minimum"][k] > .8, (k, result)
    assert max(map(abs, result["rest"].values())) < .001, result
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("html", type=Path)
    parser.add_argument("out", type=Path)
    parser.add_argument("--seconds", type=float, default=30)
    parser.add_argument("--engines", nargs="+", default=["webgl", "canvas", "svg"])
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    flags = [f for f in FLAGS if f != "--disable-gpu"]
    with sync_playwright() as api, api.chromium.launch(channel="chrome", args=flags) as browser:
        report = dict(chrome=browser.version, seconds=args.seconds, checks=[])
        for mode in args.engines:
            report["checks"].append(check(browser, args, mode))
            (args.out / "summary.json").write_text(json.dumps(report, ensure_ascii=False, indent=2),
                                                  encoding="utf8", newline="\n")
