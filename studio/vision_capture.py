"""Render the authoritative rest SVG and an ID pass with identical viewport and clipping."""
import io
import subprocess
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
from observe import HERE, browser_for

ID_PASS = """() => {
 const svg=document.documentElement, table={};
 const visible=Array.from(svg.querySelectorAll('path,rect,circle,ellipse,polygon,polyline,line,use,text,image'))
   .filter(el=>el.id&&!el.closest('defs,mask,clipPath,pattern,marker,symbol'));
 const paint=visible.map(el=>{const s=getComputedStyle(el);return {fill:s.fill!=='none',stroke:s.stroke!=='none'};});
 visible.forEach((el,i)=>{
   const code=((i+1)*2654435761)>>>0, rgb=code&0xffffff;
   const color='#'+rgb.toString(16).padStart(6,'0');table[rgb]=el.id;
   if(paint[i].fill) el.style.setProperty('fill',color,'important');
   if(paint[i].stroke) el.style.setProperty('stroke',color,'important');
 });
 return table;
}"""

def grab(project, view, max_side):
    width, height = [max(1, round(v * max_side / max(view[2:]))) for v in view[2:]]
    with tempfile.TemporaryDirectory() as work, sync_playwright() as api, browser_for(api) as browser:
        svg = Path(work) / "drawing.svg"
        subprocess.run(["node", str(HERE/"cli.mjs"), "svg", str(project), str(svg)], check=True, stdout=subprocess.DEVNULL)
        page = browser.new_page(viewport={"width":width,"height":height}, device_scale_factor=1)
        page.goto(svg.as_uri(),wait_until="load")
        page.evaluate("""([view,w,h])=>{
          const svg=document.documentElement;
          svg.setAttribute('viewBox',view.join(' '));svg.setAttribute('width',w);svg.setAttribute('height',h);
          svg.setAttribute('preserveAspectRatio','none');svg.style.backgroundColor='white';
        }""",[view,width,height])
        def capture():
            return np.asarray(Image.open(io.BytesIO(page.screenshot())).convert("RGB"))
        rgb=capture()
        table=page.evaluate(ID_PASS)
        channels=capture().astype(np.uint32)
        codes=(channels[:,:,0]<<16)|(channels[:,:,1]<<8)|channels[:,:,2]
        return rgb,codes,{int(k):v for k,v in table.items()}
