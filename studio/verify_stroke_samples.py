"""Compare the Studio linear trace and browser path API on one imported SVG stroke."""
import argparse
import hashlib
from pathlib import Path
import tempfile

from playwright.sync_api import sync_playwright

from import_svg import import_project
from observe import browser_for,open_page,pack
from score_hair_continuations import write_json


COMPARE="""async ({id,side})=>{
  const {flatten}=await import('studio/source-stroke.mjs');
  const {pathSegments,serializeSegments}=await import('studio/path-data.mjs');
  const {openExportFrame}=await import('studio/export-frame.mjs');
  const {nativeStrokeSampling}=await import('studio/source-stroke-record.mjs');
  const model=JSON.parse(document.getElementById('project').textContent);
  const view=model.view,step=Math.max(view[2],view[3])/side;
  const frame=await openExportFrame(model,{view,width:Math.ceil(view[2]/step),height:Math.ceil(view[3]/step)});
  try{
    const {svg}=frame,node=svg.getElementById(id);
    const segs=pathSegments(node.getAttribute('d')).map(s=>({...s,command:s.type}));
    if(segs[0]?.type!=='M'||segs.slice(1).some(s=>!['L','H','V','Z'].includes(s.type)))throw Error('单条折线才可对照');
    const native=svg.ownerDocument.createElementNS(svg.namespaceURI,'path');
    native.setAttribute('d',serializeSegments(segs));
    const matrix=svg.getScreenCTM().inverse().multiply(node.getScreenCTM());
    const act=()=>flatten(svg,node,segs,{step});
    act();
    const started=performance.now(),{points,length}=act();
    const linearMs=performance.now()-started;
    const referenceLength=native.getTotalLength(),n=points.length-1;
    const at=i=>native.getPointAtLength(referenceLength*i/n).matrixTransform(matrix);
    at(0);
    const begin=performance.now();
    const reference=Array.from({length:n+1},(_,i)=>at(i));
    const nativeMs=performance.now()-begin;
    const deltas=reference.map((p,i)=>Math.hypot(p.x-points[i][0],p.y-points[i][1])/step).sort((a,b)=>a-b);
    let spacing=0;
    for(let i=1;i<=n;i++)spacing=Math.max(spacing,
      Math.hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1])/step);
    return {id,side,lines:segs.length-1,samples:n+1,referenceLength,length,linearMs,nativeMs,
      maxSpacingPx:spacing,spacingLimitPx:nativeStrokeSampling.sampleSpacingPx,
      maxDeltaPx:deltas[n],p95DeltaPx:deltas[Math.floor(n*.95)]};
  }finally{frame.close();}
}"""


def run(scene,target,side,out):
    out.mkdir(parents=True)
    with tempfile.TemporaryDirectory(dir=out) as d:
        project=Path(d)/'project.json'
        write_json(project,import_project(scene))
        entry=Path(d)/'player.html'
        pack(project,entry)
        with sync_playwright() as api,browser_for(api) as browser:
            page=open_page(browser,entry,(720,640),False)
            result=page.evaluate(COMPARE,dict(id=target,side=side))
            result.update(browser=browser.version,sceneSha256=hashlib.sha256(scene.read_bytes()).hexdigest())
            page.close()
    write_json(out/'samples.json',result)
    print(result)
    assert result['maxSpacingPx']<=result['spacingLimitPx']+1e-8


if __name__=='__main__':
    cli=argparse.ArgumentParser()
    cli.add_argument('scene',type=Path)
    cli.add_argument('target')
    cli.add_argument('side',type=int)
    cli.add_argument('output',type=Path)
    a=cli.parse_args()
    if not 16<=a.side<=2048:
        cli.error('输入长边应在 16 和 2048 像素之间')
    run(a.scene.resolve(),a.target,a.side,a.output.resolve())
