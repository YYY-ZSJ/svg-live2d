"""在实际 DOM 参照物上核对热点、挂点与朝向。支持嵌套阴影树和非整数像素比。"""
import tempfile
import unittest
from pathlib import Path

from benchmark_batch import build_sdk
from observe import browser_for, sync_playwright


# This oracle uses positioned HTML points. It does not read any CSS transform or application matrix.
CHECK = """async backend=>{
  const {model}=svgLive2D,createBatch=svgLive2D[backend];
  function div(parent,css){
    const el=document.createElement('div');el.style.cssText=css;parent.append(el);return el;
  }
  const frame=div(document.body,'width:630px;height:450px;margin:83px;position:relative;transform-origin:65% 31%');
  const shell=frame.attachShadow({mode:'open'});
  const host=div(shell,'width:427.5px;height:319.25px;position:absolute;left:51px;top:36px');
  const stage=await createBatch(model,{host,pixelRatio:1.25});
  const {canvas}=stage;
  const ref=div(host,'position:absolute;inset:0;pointer-events:none');
  const nested=div(ref,'position:relative;width:100%;height:100%');
  const marker=div(nested,'width:0;height:0;position:absolute');
  const actor=stage.add(),[ox,oy,w,h]=model.view;
  const max={point:0,reverse:0,angle:0,hits:0};
  async function check(rect){
    actor.place(rect);
    const {width,height}=await stage.update(.081);
    const [u,v,a,b]=rect,scale=Math.min(a*width/w,b*height/h);
    function point([x,y]){
      marker.style.left=((u+a/2)+(x-ox-w/2)*scale/width)*100+'%';
      marker.style.top=((v+b/2)+(y-oy-h/2)*scale/height)*100+'%';
      const {left,top}=marker.getBoundingClientRect();
      return [left,top];
    }
    const distance=([x,y],[r,s])=>Math.hypot(r-x,s-y);
    const local=actor.attachment('blade'),tip=actor.attachment('blade',{screen:true});
    const expected=point(local.point),ang=local.angle*Math.PI/180;
    const end=point([local.point[0]+80*Math.cos(ang),local.point[1]+80*Math.sin(ang)]);
    const delta=Math.atan2(end[1]-expected[1],end[0]-expected[0])-tip.angle*Math.PI/180;
    max.angle=Math.max(max.angle,Math.abs(Math.atan2(Math.sin(delta),Math.cos(delta)))*180/Math.PI);
    max.point=Math.max(max.point,distance(expected,tip.point));
    for(const xy of [[ox,oy],[ox+w,oy+h],[ox+w/2,oy+h/2],local.point]){
      max.point=Math.max(max.point,distance(point(xy),actor.toScreen(xy)));
      max.reverse=Math.max(max.reverse,distance(xy,actor.toLocal(point(xy))));
    }
    const area=actor.attachment('helmet').points;
    const center=[0,1].map(i=>area.reduce((sum,p)=>sum+p[i],0)/area.length);
    if(actor.hitTest(point(center)).includes('helmet'))max.hits++;
  }
  for(const t of ['','scale(-.83,1.21)','rotate(24deg) scale(-1.25,.65) skewX(11deg)']){
    frame.style.transform=t;
    await check([0,0,1,1]);
    host.style.rotate='-16deg';host.style.scale='.91 -1.03';
    host.style.zoom='1.1';
    for(const n of [ref,canvas]){
      Object.assign(n.style,{boxSizing:'border-box',padding:'2px 6px 4px 8px',
        border:'3px solid transparent',transform:'rotate(-9deg) scale(-1,1.05)',transformOrigin:'30% 65%'});
    }
    await check([.4,.08,.5,.64]);
    host.style.rotate=host.style.scale=host.style.zoom='';
    for(const n of [ref,canvas]){
      for(const k of ['boxSizing','padding','border','transform','transformOrigin'])n.style[k]='';
    }
  }
  frame.style.transform='scaleX(0)';
  try{actor.toLocal([10,15]);max.singular=false;}catch{max.singular=true;}
  stage.dispose();frame.remove();
  return max;
}"""


class ScreenTest(unittest.TestCase):
    def test_canvas(self):
        with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, browser_for(api) as browser:
            html, _ = build_sdk(Path(tmp), "game")
            p = browser.new_page(viewport={"width": 960, "height": 720})
            p.goto(html.as_uri())
            p.wait_for_function("!!window.svgLive2D")
            p.locator("#toggle").click()
            p.evaluate("svgLive2D.actors.splice(0).forEach(a=>a.dispose());document.body.replaceChildren()")
            for backend in ('createBatch','createParallelBatch'):
                result = p.evaluate(CHECK, backend)
                self.assertTrue(result["singular"])
                self.assertEqual(result["hits"], 6)
                self.assertLess(result["point"], .08, result)
                self.assertLess(result["reverse"], .12, result)
                self.assertLess(result["angle"], .08, result)
                print(backend, result)


if __name__ == "__main__":
    unittest.main()
