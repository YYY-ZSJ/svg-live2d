"""采集批绘的 CPU 采样热点，同时区分姿态求值与画布上传。"""
import argparse
from collections import Counter
from pathlib import Path
import tempfile
import subprocess
from observe import sync_playwright, browser_for, HERE


def hot_functions(nodes, imports):
    """Chrome may truncate data: URLs inside a UTF-8 sequence or Base64 group."""
    totals = Counter()
    scripts = {}
    for node in nodes:
        call = node['callFrame']
        key = call['functionName'] or '(anonymous)'
        url = call['url']
        if url.startswith('data:text/javascript;base64,'):
            script = call['scriptId']
            if script not in scripts:
                names = [name for name, source in imports.items() if source.startswith(url)]
                scripts[script] = names[0] if len(names) == 1 else 'script ' + script
            key += f" {scripts[script]}:{call['lineNumber'] + 1}"
        totals[key] += node.get('hitCount', 0)
    return totals


def profile(project, count, frames, loop=False):
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, browser_for(api, hardware=True) as browser:
        folder=Path(tmp)/"sdk"
        subprocess.run(["node",HERE/"cli.mjs","sdk",project,folder],check=True,stdout=subprocess.DEVNULL)
        page=browser.new_page(viewport={"width":1280,"height":720})
        page.goto((folder/'index.html').as_uri())
        page.wait_for_function('!!window.svgLive2D')
        imports = page.evaluate("""JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports""")
        page.evaluate("""async ([n,loop])=>{
          document.getElementById("toggle").click();
          const {actors,model,createBatch,gridCell}=svgLive2D;
          actors.splice(0).forEach(a=>a.dispose());
          const host=document.getElementById('stage');
          host.style.cssText='position:fixed;inset:0;height:100vh;width:100vw';
          window.b=await createBatch(model,{host});
          for(let i=0;i<n;i++){
            const a=b.add({rect:gridCell(i,n)});
            if(loop)a.setLoop(true);
            actors.push(a);a.update(i*model.animation.duration/n);
          }
          window.measure=async frames=>{
            const solve=[],paint=[];
            for(let i=0;i<frames;i++){
              await new Promise(r=>requestAnimationFrame(r));
              const start=performance.now();
              actors.forEach(a=>a.update(1/60));
              const middle=performance.now();b.render();
              solve.push(middle-start);paint.push(performance.now()-middle);
            }
            function times(a){
              a.sort((x,y)=>x-y);
              return [.5,.95].map(t=>a[Math.floor(t*frames)].toFixed(2));
            }
            return {solve:times(solve),paint:times(paint),stats:b.stats,
              loop:actors[0].loop,endPlayheads:new Set(actors.map(a=>a.time)).size};
          };
          await measure(20);
        }""",[count,loop])
        cdp=page.context.new_cdp_session(page)
        cdp.send("Profiler.enable")
        cdp.send("Profiler.start")
        print(page.evaluate('measure',frames))
        report=cdp.send('Profiler.stop')['profile']
        totals = hot_functions(report['nodes'], imports)
        print(sum(totals.values()), 'samples', totals.most_common(24))
        page.evaluate("b.dispose()")


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("project",type=Path)
    parser.add_argument("--count",type=int,default=30)
    parser.add_argument("--frames",type=int,default=90)
    parser.add_argument("--loop",action="store_true",help="循环主轴，防止短片停留在末帧")
    args=parser.parse_args()
    profile(args.project,args.count,args.frames,args.loop)
