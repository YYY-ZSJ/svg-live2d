"""用原尺寸、透明底、白填充分离比较 SVG 数值控制点与画布栅格误差。"""
import argparse
import json
from pathlib import Path
from observe import browser_for, sync_playwright


PROBE = """async steps=>{
  const {model,actors,createInstance}=svgLive2D;
  document.getElementById('toggle').click();actors.splice(0).forEach(a=>a.dispose());
  const {bindOutline,outlineControls}=await import('studio/outline-forms.mjs');
  const {pathSegments}=await import('studio/path-data.mjs');
  const {outlineTile}=await import('studio/batch-outlines.mjs');
  const ref=createInstance(model);ref.setLoop(true);
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');document.body.append(svg);
  const paths=new Map();
  function visit(n){
    if(!Array.isArray(n))return;
    if(n[0]==='path')paths.set(n[1].id,n[1].d);
    for(let i=2;i<n.length;i++)visit(n[i]);
  }
  visit(model.source.svg);
  const dt=model.animation.duration/steps;
  const poses=Array.from({length:steps},(_,i)=>ref.update(i?dt:0).pose);
  function pointDelta(segments,path,id){
    const parsed=pathSegments(path);
    if(parsed.length!==segments.length)throw Error('轮廓段数改变 '+id);
    let error=0;
    for(const [i,s] of segments.entries())for(const key of ['from','end','c1','c2','q']){
      if(!s[key]&&!parsed[i][key])continue;
      for(const j of [0,1])error=Math.max(error,Math.abs(s[key][j]-parsed[i][key][j]));
    }
    return error;
  }
  function probe(id){
    const forms=model.rig.outlines.filter(f=>f.target===id);
    const d=paths.get(id),draw=bindOutline(d,forms),curve=outlineControls(d,forms);
    const ink=document.createElementNS(svg.namespaceURI,'path');
    svg.append(ink);ink.setAttribute('d',d);ink.setAttribute('fill','#fff');
    const box=ink.getBBox();
    const sample=pad=>({x:Math.floor(box.x-pad-4),y:Math.floor(box.y-pad-4),
      w:Math.ceil(box.width+2*pad+10),h:Math.ceil(box.height+2*pad+10),step:1});
    const tile=outlineTile(svg,ink,forms,sample),grid=tile.full,actor=tile.actor(grid);
    const {x,y,w,h}=grid,canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    let total=0,peak=0,nonzero=0,high=0,filled=0,pointError=0,worst;
    for(const [frame,pose] of poses.entries()){
      const path=draw(pose);
      curve.apply(pose);
      pointError=Math.max(pointError,pointDelta(curve.segments,path,id));
      actor.update(pose);
      ctx.clearRect(0,0,w,h);ctx.save();actor.draw(ctx);ctx.restore();
      const a=ctx.getImageData(0,0,w,h).data;
      ctx.clearRect(0,0,w,h);ctx.save();ctx.translate(-x,-y);ctx.fill(new Path2D(path));ctx.restore();
      const b=ctx.getImageData(0,0,w,h).data;
      for(let j=3;j<a.length;j+=4){
        const delta=Math.abs(a[j]-b[j]);
        if(delta>peak){
          peak=delta;
          const pixel=(j-3)/4;
          worst={frame,seconds:frame*dt,x:x+pixel%w,y:y+Math.floor(pixel/w),direct:a[j],serialized:b[j]};
        }
        total+=delta;
        if(delta)nonzero++;
        if(delta>48)high++;
        if(a[j]||b[j])filled++;
      }
    }
    ink.remove();
    return {id,w,h,total,nonzero,peak,high,filled,pointError,worst};
  }
  const rows=Array.from(new Set(model.rig.outlines.map(f=>f.target)),probe);
  ref.dispose();svg.remove();return rows;
}"""


def compare(sdk, output, steps):
    with sync_playwright() as api, browser_for(api) as browser:
        page=browser.new_page(offline=True)
        page.goto((sdk/'index.html').resolve().as_uri())
        page.wait_for_function('!!window.svgLive2D')
        rows=page.evaluate(PROBE,steps)
        report=dict(chrome=browser.version, steps=steps, paths=rows)
    output.parent.mkdir(parents=True,exist_ok=True)
    output.write_text(json.dumps(report,indent=2,ensure_ascii=False)+'\n',encoding='utf8')
    assert rows and all(row['pointError']==0 for row in rows), '控制点有差异，请检查逐层报告'
    worst=max(rows,key=lambda row:row['peak'])
    print(len(rows),'paths,',sum(row['high'] for row in rows),'over 48/255, peak',worst['peak'],worst['id'],worst.get('worst'))


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('sdk',type=Path)
    parser.add_argument('output',type=Path)
    parser.add_argument('--steps',type=int,default=17)
    args=parser.parse_args()
    if args.steps<1:
        parser.error('请指定正的观测步数')
    compare(args.sdk,args.output,args.steps)
