"""Compare independently opened SVG/PNG/GIF with a transparent screenshot of the actual Studio surface."""
import argparse
import hashlib
import json
import subprocess
import tempfile
import zipfile
from io import BytesIO
from pathlib import Path
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import HERE,browser_for,open_page,pack
from release_assets import collect

ART='''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 72"><defs>
<linearGradient id="ink" x2="1" y2=".8"><stop stop-color="#3255a6"/><stop offset=".7" stop-color="#e18678"/><stop offset="1" stop-color="#f3b656"/></linearGradient>
<clipPath id="cut"><ellipse cx="47" cy="34" rx="35" ry="24"/></clipPath>
<mask id="stencil"><path d="M0 0h96v72H0z" fill="white"/><circle cx="48" cy="30" r="5" fill="black"/></mask></defs>
<style>.sleeve>path{fill:url(#ink);stroke:#57577b;stroke-width:2}</style>
<g id="cloth" opacity=".73" clip-path="url(#cut)" mask="url(#stencil)" class="sleeve"><path id="fabric" d="M3 14Q37 4 88 19L84 46Q66 64 10 54Z"/>
<path d="M12 45Q45 55 77 42" style="fill:none;stroke:#fff7d8;stroke-width:1"/></g>
<image id="badge" href="mark.png" x="7" y="5" width="9" height="8"/></svg>'''
SIZE=(192,144)


def setup(tmp):
    svg=tmp/'sleeve.svg';svg.write_text(ART,encoding='utf8')
    Image.new('RGBA',(3,3),(35,154,132,255)).save(tmp/'mark.png')
    m=import_project(svg);m['rig']['parameters']={'bend':{'min':0,'max':1}};m['pose']={'bend':0}
    m['rig']['skins']=[{'id':'fabric-cage','target':'cloth','mesh':{'vertices':[[0,0],[96,0],[96,72],[0,72],[48,36]],
        'triangles':[[0,1,4],[1,2,4],[2,3,4],[3,0,4]]}}]
    m['rig']['forms']=[{'id':'fold','target':'cloth','axes':[{'parameter':'bend','keys':[0,1]}],
        'keys':[{'at':[1],'value':{'offsets':[[0,0],[0,0],[0,0],[0,0],[13,-7]]}}]}]
    m['animation']={'duration':1,'loop':True,'tracks':{'bend':[[0,0,'linear'],[.5,1,'linear'],[1,0]]}}
    f=tmp/'sleeve.json';collect(m,f,[]);f.write_text(json.dumps(m),encoding='utf8');return f


def run_export(src,dest,*args,success=True):
    p=subprocess.run(['node',str(HERE/'cli.mjs'),'export-media',str(src),str(dest),*args],text=True,encoding='utf8',capture_output=True)
    if success:assert p.returncode==0,p.stderr
    else:assert p.returncode!=0,p.stdout
    return p


def pixels(data):
    return np.asarray(Image.open(BytesIO(data)).convert('RGBA'),dtype=np.int32)


def difference(a,b):
    # Compare visible color and coverage. RGB bytes of fully transparent pixels have no display meaning.
    a=a.copy();b=b.copy()
    for m in [a,b]:m[:,:,:3]=(m[:,:,:3]*m[:,:,3:]+127)//255
    d=np.abs(a-b).max(axis=2)
    return {'max':int(d.max()),'over2':int((d>2).sum()),'over8':int((d>8).sum()),'mean':float(d.mean())}


def screenshot_surface(page,t):
    page.evaluate('t=>window.renderTruth(t)',t)
    return pixels(page.screenshot(omit_background=True))


def truth_page(browser,html,size,view=None,*,geometry=False,camera=False):
    page=open_page(browser,html,size,False)
    page.evaluate("""async ([width,height,view,geometry])=>{const m=studio.snapshot(),{mountDrawing}=await import('studio/runtime.mjs'),{sampleMotion}=await import('studio/motion-runtime.mjs');
      const slot=document.createElement('div');document.body.replaceChildren(slot);document.querySelectorAll('head style').forEach(s=>s.remove());
      document.body.style.cssText='margin:0;background:transparent';slot.style.cssText='width:'+width+'px;height:'+height+'px';
      const draw=mountDrawing(slot,view?{...m,view}:m);window.renderTruth=t=>draw.draw(sampleMotion(m,t),{animation:true,time:t,inspectGeometry:geometry});}""",[*size,view,geometry])
    if camera:
        # Project the actual SVG corner independently of the exporter's fit calculation.
        page.evaluate("""()=>{
          const svg=document.querySelector('svg'),{x,y}=svg.viewBox.baseVal;
          const p=new DOMPoint(x,y).matrixTransform(svg.getScreenCTM());
          const inset=n=>Math.max(0,Math.ceil(+n.toFixed(6)));
          svg.parentElement.style.clipPath='inset('+inset(p.y)+'px '+inset(p.x)+'px)';
        }""")
    return page


def mouse_crop(browser,tmp,output):
    source=HERE/'examples/mouse-head.svgrig.json';html=tmp/'mouse.html';pack(source,html,'editor')
    view=[240,170,552,400];size=(276,200);t=1.02
    page=truth_page(browser,html,size,view);reference=screenshot_surface(page,t)
    cropped=tmp/'mouse-crop.png';run_export(source,cropped,'--width','276','--view',*map(str,view),'--time',str(t))
    rgba=pixels(cropped.read_bytes());assert rgba.shape[:2]==(200,276)
    error=difference(rgba,reference);assert error['over8']<20 and error['mean']<.01,error
    (output/'mouse-crop.png').write_bytes(cropped.read_bytes());page.close()
    return {'view':view,'size':size,'time':t,'comparison':error}


def verify(output):
    output.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as folder:
        tmp=Path(folder);src=setup(tmp);original=src.read_bytes();html=tmp/'ed.html';pack(src,html,'editor')
        png,svg,seq,gif=[tmp/n for n in ['pose.png','pose.svg','frames.zip','take.gif']]
        dims=['--width','192','--height','144']
        run_export(src,png,*dims,'--time','.5');run_export(src,svg,*dims,'--time','.5')
        run_export(src,seq,*dims,'--fps','8','--include-end');run_export(src,gif,*dims,'--fps','8')
        assert src.read_bytes()==original and '<path' in svg.read_text(encoding='utf8') and 'data:image/png;base64' in svg.read_text(encoding='utf8')
        saved=png.read_bytes();run_export(src,png,*dims,success=False);assert png.read_bytes()==saved
        failed=tmp/'bad.gif';run_export(src,failed,'--fps','501',success=False);assert not failed.exists()
        with zipfile.ZipFile(seq) as z:
            assert z.testzip() is None
            manifest=json.loads(z.read('frames.json'));assert manifest['width']==192 and manifest['height']==144
            ticks=manifest['frames'];assert [x['time'] for x in ticks]==[i/8 for i in range(9)]
            assert ticks[0]['name']=='frame-000001.png' and ticks[-1]['name']=='frame-000009.png'
            frames=[pixels(z.read(f['name'])) for f in ticks]
        assert np.array_equal(frames[0],frames[-1]);assert np.array_equal(frames[4],pixels(saved))
        delays=[];palette_error=0
        with Image.open(gif) as decoded:
            assert decoded.n_frames==8 and decoded.info['loop']==0
            for i,p in enumerate(frames[:-1]):
                decoded.seek(i);rgba=np.asarray(decoded.convert('RGBA'),dtype=np.int32);opaque=p[:,:,3]>=128
                assert np.array_equal(opaque,rgba[:,:,3]>0),i
                palette_error=max(palette_error,float(np.abs(p[:,:,:3][opaque]-rgba[:,:,:3][opaque]).mean()))
                delays.append(decoded.info['duration'])
        assert sum(delays)==1000 and palette_error<5,(delays,palette_error)
        with sync_playwright() as api,browser_for(api) as browser:
            art=truth_page(browser,html,SIZE)
            comparison=[difference(screenshot_surface(art,ticks[i]['time']),r) for i,r in enumerate(frames)]
            assert max(c['max'] for c in comparison)<=2,comparison
            stand=browser.new_page(viewport={'width':192,'height':144});stand.goto(svg.as_uri(),wait_until='load')
            external=difference(pixels(stand.screenshot(omit_background=True)),frames[4]);assert external['max']<=2,external
            ui=open_page(browser,html,(1250,820),False);panel=ui.locator('details').filter(has=ui.locator('[data-ex="save"]'));panel.locator('summary').click()
            for field,v in [('w','192'),('h','144')]:panel.locator(f'[data-ex="{field}"]').fill(v)
            panel.locator('[data-ex="origin"]').select_option('time');panel.locator('[data-ex="time"]').fill('.5')
            with ui.expect_download() as d:panel.locator('[data-ex="save"]').click()
            check=tmp/'ui.png';d.value.save_as(check);assert np.array_equal(pixels(check.read_bytes()),frames[4])
            for choice,reference in [('svg',svg),('png-sequence',seq),('gif',gif)]:
                panel.locator('[data-ex="format"]').select_option(choice)
                if choice!='svg':
                    panel.locator('[data-ex="fps"]').fill('8');panel.locator('[data-ex="endFrame"]').set_checked(choice=='png-sequence')
                with ui.expect_download() as download:panel.locator('[data-ex="save"]').click()
                ui_file=tmp/('ui-'+reference.name);download.value.save_as(ui_file)
                assert ui_file.read_bytes()==reference.read_bytes(),choice
            assert ui.evaluate('studio.snapshot().source.svg')==json.loads(original)['source']['svg']
            mouse=mouse_crop(browser,tmp,output)
        for path in [svg,png,gif,seq]:(output/path.name).write_bytes(path.read_bytes())
        (output/'sleeve.svgrig.json').write_bytes(original)
        result={'fixture':'已知 4 片非线性表面、渐变、半透明、clip、mask、工程内位图','size':SIZE,'checks':comparison,
                'staticSvgIndependent':external,'gifFrames':8,'gifDelaysMs':delays,'gifAlphaThresholdExact':True,'gifOpaqueMeanError':palette_error,
                'sequenceFrames':len(ticks),'sequenceClosed':True,'unchangedSource':True,'uiMatches':['png','svg','png-sequence','gif'],'noClobberOrPartial':True,
                'seqSha256':hashlib.sha256(seq.read_bytes()).hexdigest(),'mouseCrop':mouse}
        (output/'media.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf8');print(json.dumps(result,ensure_ascii=False))


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('output',type=Path);verify(p.parse_args().output)
