"""离线编辑器的 180 轨 / 43,380 键操作基准。"""
import argparse
import json
from pathlib import Path
import subprocess
import tempfile
from time import perf_counter

from observe import HERE, browser_for, open_page, pack, sync_playwright

PROJECT = """import {blankProject} from './project-settings.mjs';
const m=blankProject('长片段键表',800,540);
m.source.svg.push(['circle',{cx:'400',cy:'270',r:'105',fill:'#248371'}]);
m.animation.duration=10;
for(let i=0;i<180;i++){
 const id='axis'+String(i+1).padStart(3,'0');
 m.rig.parameters[id]={min:-1,max:1};m.pose[id]=0;
 m.animation.tracks[id]=Array.from({length:241},(_,k)=>[k/24,Math.sin(.07*k+.3*i)*.97,'linear']);
}

console.log(JSON.stringify(m));"""

MEASURE = """async ()=>{
 const two=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
 const panel=document.querySelector('.motion-sheet'), box=panel.querySelector('[data-rows]'),q=k=>panel.querySelector('[data-'+k+']');
 const start=performance.now();
 document.querySelector('[data-view=timeline]').click();
 await two();await two();
 const open=performance.now()-start;
 const count=()=>panel.querySelectorAll('[data-key]').length;
 let peak=count(),rests=[],changes=[];
 for(let i=0;i<3;i++){
   const t=performance.now();
   q('zoom').value=String(2**(i+1));q('zoom').dispatchEvent(new Event('change'));
   await two();changes.push(+(performance.now()-t).toFixed(1));
   const u=performance.now();
   box.scrollTop=[.45,.10,1][i]*box.scrollHeight;
   box.scrollLeft=[.3,.6,1][i]*box.scrollWidth;
   await two();rests.push(+(performance.now()-u).toFixed(1));peak=Math.max(peak,count());
 }
 return {open:+open.toFixed(1),mounted:peak,zoomMs:changes,scrollMs:rests,rows:panel.querySelectorAll('[data-labels] div').length,final:!!panel.querySelector('[data-track="param:axis180"][data-key="240"]')};
}"""


def probe(page):
    stats = page.evaluate(MEASURE)
    last = page.locator('[data-track="param:axis180"][data-key="240"]')
    start = perf_counter()
    last.click()
    page.wait_for_function("!!document.querySelector('[data-track=\"param:axis180\"][data-key=\"240\"][aria-pressed=true]')")
    stats['clickMs'] = round(1000*(perf_counter()-start), 1)
    return stats

SCROLL = """async ()=>{
 const sheet=document.querySelector('.motion-sheet');
 const box=sheet.querySelector('[data-rows]');
 const next=()=>new Promise(r=>requestAnimationFrame(r));
 const zoom=sheet.querySelector('[data-zoom]');
 zoom.value='1';zoom.dispatchEvent(new Event('change'));
 box.scrollTo(0,0);await next();await next();
 const gaps=[],steps=180,dy=(box.scrollHeight-box.clientHeight)/steps;
 let prev=performance.now(),misses=0;
 for(let i=1;i<=steps;i++){
   box.scrollTop=Math.round(dy*i);await next();
   const now=performance.now();gaps.push(now-prev);prev=now;
   const row=Math.ceil((box.scrollTop+box.clientHeight/2-24)/36);
   const id='param:axis'+String(row).padStart(3,'0');
   if(!sheet.querySelector('[data-track="'+id+'"][data-key="120"]'))misses++;
 }
 gaps.sort((a,b)=>a-b);
 return {steps,misses,p95Ms:+gaps[Math.ceil(steps*.95)-1].toFixed(1),
    maxMs:+gaps.at(-1).toFixed(1),elapsedMs:Math.round(gaps.reduce((s,t)=>s+t))};
}"""


def build_sheet(root):
    src, html = root/'dense.json', root/'studio.html'
    src.write_bytes(subprocess.check_output(['node', '--input-type=module', '-e', PROJECT], cwd=HERE))
    pack(src, html, 'editor')
    return html


def run(browser, file):
    page = open_page(browser, file, (1320, 850), False)
    try:
        result = probe(page)
        result['scroll'] = page.evaluate(SCROLL)
        if not result['final'] or result['rows'] != 180 or result['scroll']['misses']:
            raise RuntimeError(result)
        return result
    finally:
        page.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    parser.add_argument('--baseline', type=Path, help='同一测试工程的旧版离线编辑器')
    parser.add_argument('--rounds', type=int, default=5, choices=range(1, 21))
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as folder, sync_playwright() as api, browser_for(api) as browser:
        builds = [('current', build_sheet(Path(folder)))]
        if args.baseline:
            builds.insert(0, ('baseline', args.baseline))
        data = dict(browser=browser.version, viewport=[1320, 850], gpu=False, rows=180, total=43380,
                    runs=[])
        for i in range(args.rounds):
            for name, file in builds:
                item = dict(build=name, round=i+1, **run(browser, file))
                data['runs'].append(item)
                print(json.dumps(item), flush=True)
            builds.reverse()
        args.output.write_text(json.dumps(data, indent=2)+'\n', encoding='utf8')


if __name__ == '__main__':
    main()
