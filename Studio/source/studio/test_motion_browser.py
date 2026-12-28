"""Exercise packed editor/player, real mouse SVG, authored motion, downloads and CSS-space inertia."""
import argparse
import json
import shutil
import subprocess
import tempfile
from pathlib import Path

from PIL import Image, ImageChops
from playwright.sync_api import sync_playwright
from observe import HERE, browser_for, open_page, pack, screenshot


def save_frame(page, path):
    path.write_bytes(screenshot(page))


def artwork_points(page):
    return page.evaluate("""() => {
      const svg=document.querySelector('#drawing svg');
      const groups={hair_front_B1:[[410,229],[289,412]],cape:[[271,581],[501,632],[335,836.5]],pendant_gem:[[164,855],[61,908]]};
      return Object.fromEntries(Object.entries(groups).map(([id,pts])=>[id,pts.map(([x,y])=>{
        const p=new DOMPoint(x,y).matrixTransform(svg.getElementById(id).getScreenCTM());return [p.x,p.y];
      })]));
    }""")


def css_local_test(page):
    return page.evaluate("""async()=>{
      const {bindSpringTransform}=await import('studio/dynamics-transform.mjs');
      const n=document.createElement('div');n.innerHTML=`<svg width="220" height="180" viewBox="-50 -20 220 180"><style>
        .p {transform:rotate(21deg);transform-origin:68% 23%;transform-box:fill-box} .p>path{fill:red}
      </style><g transform="translate(20 8) scale(1.2 .8)"><g id="part" class="p" transform="scale(2)"><path d="M0 0h40v60H0z"/></g></g></svg>`;
      document.body.append(n);const part=n.querySelector('#part'),path=part.querySelector('path'),base=DOMMatrix.fromMatrix(part.getScreenCTM());
      const draw=bindSpringTransform(part), vals=[1,.12,.08,1,5,-3], wanted=base.multiply(new DOMMatrix(vals));
      draw(vals);const result=path.getScreenCTM(), error=(a,b)=>Math.max(...['a','b','c','d','e','f'].map(k=>Math.abs(a[k]-b[k])));
      const painted=getComputedStyle(path).fill;draw(null);const reset=error(base,part.getScreenCTM());
      const original=part.getAttribute('transform');n.remove();return {moving:error(wanted,result),reset,painted,original};
    }""")


def verify(project, output):
    output.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as folder:
        tmp=Path(folder); working=tmp/'mouse.svgrig.json';shutil.copyfile(project,working)
        subprocess.run(['node',str(HERE/'cli.mjs'),'apply',str(working),str(HERE/'motion-mouse.json')],check=True,stdout=subprocess.DEVNULL)
        editor=tmp/'editor.html'; player=tmp/'player.html';pack(working,editor,'editor');pack(working,player,'player')
        with sync_playwright() as api, browser_for(api) as browser:
            ui=open_page(browser,editor,(1280,820),capture=False)
            stage=open_page(browser,player,(710,760));stage.evaluate("document.querySelector('#drawing svg').setAttribute('viewBox','40 150 730 800')")
            css=css_local_test(stage);assert css['moving']<.001 and css['reset']<1e-6 and css['painted']=='rgb(255, 0, 0)' and css['original']=='scale(2)',css
            samples=stage.evaluate("""()=>Array.from({length:121},(_,i)=>{const t=i/24,r=studio.seek(t);return {t,physics:r.physics};})""")
            assert all(len(f['physics'])==3 for f in samples)
            worst=max(samples,key=lambda f:min(abs(s['offset']) for s in f['physics']));t=worst['t']
            end,begin=samples[-1]['physics'],samples[0]['physics']
            seam=max(abs(a[k]-b[k]) for a,b in zip(end,begin) for k in ('position','velocity','offset'));assert seam<1e-8,seam
            state=stage.evaluate('t=>studio.seek(t)',t);moving=artwork_points(stage);save_frame(stage,output/'惯性.png')
            assert state['physics']==worst['physics']
            stage.evaluate('p=>studio.preview(p)',state['pose']);still=artwork_points(stage);save_frame(stage,output/'同姿态静态.png')
            from math import dist
            delta={k:[dist(a,b) for a,b in zip(moving[k],p)] for k,p in still.items()}
            assert max(delta['hair_front_B1'][0],*delta['cape'][:2],delta['pendant_gem'][0])<1e-4,delta
            assert min(v[-1] for v in delta.values())>.8,delta
            a=Image.open(output/'同姿态静态.png').convert('RGB');b=Image.open(output/'惯性.png').convert('RGB')
            diff=ImageChops.difference(a,b);assert diff.getbbox();diff.save(output/'差异.png')
            r,g,b=diff.split();equal_pixels=ImageChops.lighter(ImageChops.lighter(r,g),b).histogram()[0]
            changed=diff.width*diff.height-equal_pixels
            assert ui.evaluate('t=>studio.seek(t).physics',t)==state['physics']

            ui.locator('details').filter(has=ui.locator('[data-m="settings"]')).locator('summary').click()
            ui.locator('[data-m="owner"]').select_option('head_accent');ui.locator('[data-m="track"]').select_option('roll')
            for name,value in [('time','.45'),('value','3.5')]:ui.locator(f'[data-m="{name}"]').fill(value)
            ui.locator('[data-m="curve"]').select_option('linear');ui.locator('[data-m="writeKey"]').click()
            get_keys="studio.snapshot().animation.clips.find(c=>c.id==='head_accent').tracks.roll"
            ui.wait_for_function(get_keys+'.some(k=>k[0]===.45)');edited=ui.evaluate('()=>'+get_keys)
            ui.locator('#undo').click();assert len(ui.evaluate('()=>'+get_keys))==len(edited)-1
            ui.locator('#redo').click();assert ui.evaluate('()=>'+get_keys)==edited
            persisted=ui.evaluate('t=>studio.seek(t)',t)
            with ui.expect_download() as pending:ui.locator('#save').click()
            saved=tmp/'edited.svgrig.json';pending.value.save_as(saved);ui.close();stage.close()
            pack(saved,tmp/'reopened.html','editor');reopened=open_page(browser,tmp/'reopened.html',(1280,820),capture=False)
            assert reopened.evaluate('studio.observe().physics')==persisted['physics']
            assert reopened.evaluate('t=>studio.seek(t).pose',t)==persisted['pose']
            reopened.close()
    result={'frames':len(samples),'seconds':t,'maxSeamError':seam,'pixelChanges':changed,'screenDisplacementsPx':delta,
            'CSS':css,'editorPlayerEqual':True,'undoRedo':True,'downloadReopenEqual':True}
    (output/'motion-evidence.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
    return result


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('output',type=Path);p.add_argument('--project',type=Path,default=HERE/'examples/mouse-head.svgrig.json')
    args=p.parse_args();print(json.dumps(verify(args.project,args.output),ensure_ascii=False,indent=2))
