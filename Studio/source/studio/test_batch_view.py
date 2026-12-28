"""Compare actor placement and binding queries to the browser's native SVG viewport."""
import argparse
import json
import tempfile
from pathlib import Path

from benchmark_batch import FLAGS, build_sdk, sync_playwright
from test_batch_browser import compare


INIT = """async ()=>{
  const {model,actors,createInstance,createBatch}=svgLive2D;
  const {loadModel}=await import('studio/web-runtime.mjs');
  document.getElementById('toggle').click();actors.splice(0).forEach(a=>a.dispose());
  document.body.replaceChildren();document.body.style.background='transparent';
  const host=()=>{
    const el=document.createElement('div');document.body.append(el);
    el.style.cssText='position:fixed;left:0;top:0;width:100%;height:100%;display:grid';
    return el;
  };
  const svg=host(),gpu=host();
  window.show=i=>{
    svg.style.opacity=i?'0':'1';gpu.style.opacity=i?'1':'0';
  };
  window.mountPair=async value=>{
    const m=structuredClone(model);
    m.view[0]-=9;m.view[1]+=7;
    if(value)m.source.svg[1].preserveAspectRatio=value;
    const frozen=loadModel(m),native=createInstance(frozen,{host:svg}),batch=await createBatch(frozen,{host:gpu});
    const actor=batch.add();
    for(const a of [native,actor])a.update(.17);
    window.measure=()=>{
      batch.render();
      const delta=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
      const abs=[],rel=[];
      for(const p of [[0,0],[175,50],m.view.slice(0,2),m.view.slice(2)]){
        const q=native.toScreen(p);
        abs.push(delta(actor.toScreen(p),q));rel.push(delta(actor.toLocal(q),p));
      }
      const get=(a,id)=>a.attachment(id,{screen:true});
      const tip=get(native,'blade'),copy=get(actor,'blade');
      abs.push(delta(tip.point,copy.point));
      const bounds=get(native,'helmet').points,outline=get(actor,'helmet').points;
      for(let i=0;i<bounds.length;i++)abs.push(delta(bounds[i],outline[i]));
      const center=[0,1].map(i=>bounds.reduce((sum,p)=>sum+p[i],0)/bounds.length);
      for(const a of [native,actor]){
        if(!a.hitTest(center).includes('helmet')||a.hitTest([-10000,-10000]).includes('helmet'))throw Error('点击区域不符');
      }
      return {screen:Math.max(...abs),inverse:Math.max(...rel),angle:Math.abs(tip.angle-copy.angle)};
    };
    window.endPair=()=>{native.dispose();batch.dispose();return svg.childElementCount+gpu.childElementCount;};
  };
}"""


def run(output, software):
    flags = FLAGS if software else [f for f in FLAGS if f != '--disable-gpu']
    alignment = ('Min', 'Mid', 'Max')
    cases = ['', 'none'] + [f'x{x}Y{y} {mode}' for mode in ('meet', 'slice') for x in alignment for y in alignment]
    sizes = [(480, 256), (240, 432)]
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, api.chromium.launch(channel='chrome',args=flags) as browser:
        page = browser.new_page(viewport=dict(width=480,height=256), device_scale_factor=1)
        html, _ = build_sdk(Path(tmp), 'game')
        page.goto(html.as_uri())
        page.wait_for_function('!!window.svgLive2D')
        page.evaluate(INIT)
        rows = []
        for mode in cases:
            page.evaluate('mountPair',mode)
            for w,h in sizes:
                page.set_viewport_size(dict(width=w,height=h))
                record = dict(fit=mode, size=[w,h], **page.evaluate('measure()'))
                record.update(compare(page,'fit',None))
                rows.append(record)
                assert max(record[k] for k in ('screen','inverse','angle')) < .001, record
                assert record['mae'] < 2 and record['strong'] < .025 and record['alphaStrong'] < .01, record
            assert not page.evaluate('endPair()')
            sizes.reverse()
        output.parent.mkdir(exist_ok=True,parents=True)
        output.write_text(json.dumps(dict(chrome=browser.version,software=software,cases=rows),indent=2),
                          encoding='utf8',newline='\n')
        print(len(rows),{k:max(r[k] for r in rows) for k in ('screen','inverse','angle','mae','alphaStrong')})
        page.close()


if __name__=='__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('path',type=Path)
    parser.add_argument('--software',action='store_true')
    args = parser.parse_args()
    run(args.path,args.software)
