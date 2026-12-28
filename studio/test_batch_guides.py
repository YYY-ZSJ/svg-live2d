"""Compare the moving guide with the authored SVG, the SDK and the worker renderer."""
import argparse
import json
import tempfile
from pathlib import Path

from test_ai_editor import guided_arm
from test_batch_browser import compare
from test_batch_crossings import build, run_cases
from test_batch_parallel import CHECK

TIMES=[0,.75,.25,1,.5,.02,.98,.5]
INIT="""async ()=>{
  const {model,actors,createInstance,createBatch}=svgLive2D;
  document.getElementById('toggle').click();
  actors.splice(0).forEach(a=>a.dispose());
  document.body.replaceChildren();document.body.style.background='transparent';
  const host=()=>{
    const div=document.createElement('div');
    div.style.cssText='position:fixed;inset:0';document.body.append(div);return div;
  };
  const svg=host(),gpu=host(),batch=await createBatch(model,{host:gpu,profile:true});
  const list=[createInstance(model,{host:svg}),createInstance(model),batch.add()];
  window.frame=t=>{
    for(const actor of list)actor.seek(t);
    const stats=batch.render(),[a,b,c]=list.map(x=>x.observe().modeling.bones);
    if(JSON.stringify(b)!==JSON.stringify(c))throw Error('无界面 SDK 与 GPU 解算不一致');
    let peak=0;
    for(const [id,m] of Object.entries(a))for(const [i,v] of m.entries())
      peak=Math.max(peak,Math.abs(v-c[id][i]));
    return {matrixError:peak,star:c.star.slice(4),timings:stats.timings};
  };
  window.show=i=>{svg.style.visibility=i?'hidden':'visible';svg.style.opacity=i?'0':'1';gpu.style.visibility=i?'visible':'hidden';};
  window.done=()=>{for(const actor of list)actor.dispose();batch.dispose();return svg.childElementCount+gpu.childElementCount;};
}"""


def check(browser,html,name,out):
    page=browser.new_page(viewport={'width':720,'height':480},offline=True)
    page.goto(html)
    page.wait_for_function('!!window.svgLive2D')
    page.evaluate(INIT)
    rows,frames=[],[]
    for i,t in enumerate(TIMES):
        row=page.evaluate('t=>frame(t)',t)
        rows.append(row)
        assert row['matrixError']<.001,row
        assert set(row['timings'])=={'layoutMs','geometryMs','submitMs'}
        frames.append(compare(page,f'{name}-{i}',out))
    assert rows[4]['star']==rows[-1]['star']
    assert len({tuple(row['star']) for row in rows})>=6
    assert page.evaluate('done()')==0
    page.close()
    worst={key:max(f[key] for f in frames) for key in frames[0]}
    assert worst['mae']<2 and worst['strong']<.025 and worst['alphaStrong']<.01,worst
    page=browser.new_page(viewport={'width':480,'height':320},offline=True)
    page.goto(html)
    page.wait_for_function('!!window.svgLive2D')
    parallel=page.evaluate(CHECK,[[[t,''] for t in (0,.25,.125,.375,.25,.5)],4,2])
    page.close()
    result=dict(name=name,frames=len(frames),worst=worst,parallel=parallel,
                matrixError=max(r['matrixError'] for r in rows))
    print(result,flush=True)
    return result


def run(out,software=False):
    out.mkdir(parents=True)
    with tempfile.TemporaryDirectory() as folder:
        root=Path(folder)
        model=guided_arm()
        model['source']['svg'].append(['circle',dict(id='bead',cx='0',cy='0',r='5',fill='#ffbb22')])
        model['rig']['skins'].append(dict(id='follow',target='bead',weights={'star':1}))
        source=root/'track.json'
        source.write_text(json.dumps(model),encoding='utf8')
        run_cases(out,{'moving-path':build(root,'track',source)},software,check)


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output',type=Path)
    parser.add_argument('--software',action='store_true')
    args=parser.parse_args()
    run(args.output,args.software)
