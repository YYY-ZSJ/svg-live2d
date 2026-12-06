"""Render the authoritative rest SVG and an ID pass with identical viewport and clipping."""
from contextlib import contextmanager
import io
import base64
import json
import subprocess
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
from observe import HERE, browser_for
from release_assets import dependencies

# Exclude votes within 1/16 of equal coverage on either side of 50%.
BIT_MIDPOINT=127.5
MIN_BIT_MARGIN=16

ID_PASS = """() => {
 const svg=document.documentElement, table={};
 const visible=Array.from(svg.querySelectorAll('path,rect,circle,ellipse,polygon,polyline,line,use,text,image'))
   .filter(el=>el.id&&!el.closest('defs,mask,clipPath,pattern,marker,symbol'));
 const ns=svg.namespaceURI,defs=document.createElementNS(ns,'defs');
 const paint=visible.map(el=>{const s=getComputedStyle(el);return {fill:s.fill,stroke:s.stroke,filter:s.filter};});
 function tint(el,color,i,originalFilter){
   // Tint the composited alpha. A symbol or bitmap can contain its own colors and holes.
   const filter=document.createElementNS(ns,'filter'),flood=document.createElementNS(ns,'feFlood'),alpha=document.createElementNS(ns,'feComposite');
   let name='studio-visible-id-'+i;while(document.getElementById(name))name+='-';
   filter.id=name;filter.setAttribute('color-interpolation-filters','sRGB');
   flood.setAttribute('flood-color',color);alpha.setAttribute('in2','SourceGraphic');alpha.setAttribute('operator','in');
   filter.append(flood,alpha);defs.append(filter);
   el.style.setProperty('filter',(originalFilter==='none'?'':originalFilter+' ')+'url(#'+name+')','important');
   return value=>flood.setAttribute('flood-color',value);
 }
 svg.append(defs);
 const channels=visible.map((el,i)=>{
   const code=(((i+1)*2654435761)>>>0)&0xffffff;table[code]=el.id;
   const {fill,stroke,filter}=paint[i];
   const update=['image','use','text'].includes(el.localName)||fill.includes('url(')||stroke.includes('url(')||filter!=='none'
     ? tint(el,'black',i,filter)
     : color=>{
       if(fill!=='none')el.style.setProperty('fill',color,'important');
       if(stroke!=='none')el.style.setProperty('stroke',color,'important');
     };
   return {code,update};
 });
 svg.style.backgroundColor='black';
 window.studioIdPass=shift=>{
   for(const {code,update} of channels){
     const bits=code>>>shift;
     update('rgb('+[(bits&1)*255,((bits>>>1)&1)*255,((bits>>>2)&1)*255].join(',')+')');
   }
 };
 return table;
}"""

@contextmanager
def source_page(project, view, max_side, *, offline=False,white_background=True):
    width, height = [max(1, round(v * max_side / max(view[2:]))) for v in view[2:]]
    model=json.loads(Path(project).read_text(encoding="utf8"))
    resources=model.get("resources",{})
    if offline:
        missing=sorted({uri for uri in dependencies(model["source"]["svg"])
                        if not uri.startswith(("#","data:")) and uri not in resources})
        if missing:raise ValueError("离线分析需先将引用的素材导入工程资源表 · "+", ".join(missing))
    with tempfile.TemporaryDirectory() as work, sync_playwright() as api, browser_for(api) as browser:
        svg = Path(work) / "drawing.svg"
        subprocess.run(["node", str(HERE/"cli.mjs"), "svg", str(project), str(svg)], check=True, stdout=subprocess.DEVNULL)
        page = browser.new_page(viewport={"width":width,"height":height}, device_scale_factor=1,offline=offline)
        page.goto(svg.as_uri(),wait_until="load")
        page.evaluate("""([view,w,h,white])=>{
          const svg=document.documentElement;
          svg.setAttribute('viewBox',view.join(' '));svg.setAttribute('width',w);svg.setAttribute('height',h);
          svg.setAttribute('preserveAspectRatio','none');if(white)svg.style.backgroundColor='white';
        }""",[view,width,height,white_background])
        if resources:
            code=base64.b64encode((HERE/"release-resources.mjs").read_bytes()).decode("ascii")
            page.evaluate('''async ([code,resources])=>{
              const {materializeResources}=await import('data:text/javascript;base64,'+code);
              materializeResources(document.documentElement,resources);
              await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
            }''',[code,resources])
        yield page,width,height


def pixels(page):
    return np.asarray(Image.open(io.BytesIO(page.screenshot())).convert("RGB"))


def grab(project, view, max_side, *, offline=False,source_alpha=False):
    with source_page(project,view,max_side,offline=offline,white_background=not source_alpha) as (page,width,height):
        if source_alpha:
            # Preserve author-defined paper and use transparent browser backing only
            # outside the actual composition. A white fill is an opaque source paint.
            rgba=Image.open(io.BytesIO(page.screenshot(omit_background=True))).convert('RGBA')
            alpha=np.array(rgba.getchannel('A'))
            white=Image.new('RGBA',rgba.size,'white');white.alpha_composite(rgba)
            rgb=np.asarray(white.convert('RGB'))
        else:rgb=pixels(page)
        table=page.evaluate(ID_PASS)
        # A translucent highlight often mixes two IDs. Binary channels recover the dominant
        # contributor, while ambiguous bit votes and impossible 24-bit object codes abstain.
        codes=np.zeros((height,width),dtype=np.uint32)
        certain=np.ones((height,width),dtype=bool)
        for shift in range(0,24,3):
            page.evaluate("shift=>window.studioIdPass(shift)",shift)
            channels=pixels(page)
            certain&=np.all(np.abs(channels.astype(np.float32)-BIT_MIDPOINT)>=MIN_BIT_MARGIN,axis=2)
            for channel in range(3):
                codes|=(channels[:,:,channel]>BIT_MIDPOINT).astype(np.uint32)<<(shift+channel)
        codes[~certain]=0
        result=rgb,codes,{int(k):v for k,v in table.items()}
        return (*result,alpha) if source_alpha else result
