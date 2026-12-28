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

_MODULE=base64.b64encode((HERE/'structure-native-probe.mjs').read_bytes()).decode('ascii')
PROBE="""async () => {
    const {nativeProbe}=await import('data:text/javascript;base64,%s');
    const {entries,tools}=nativeProbe(document.documentElement);
    window.nativePaint=tools;
    return entries;
}"""%_MODULE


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


def dominant_ids(page,h,w,known):
    """Keep a registered paint ID only when every color bit has a clear majority."""
    code=np.zeros((h,w),np.uint32);certain=np.ones((h,w),bool)
    for shift in range(0,24,3):
        page.evaluate('s=>nativePaint.plane(s)',shift)
        image=pixels(page)
        certain&=np.all(np.abs(image.astype(np.float32)-BIT_MIDPOINT)>=MIN_BIT_MARGIN,axis=2)
        for ch in range(3):
            code|=(image[:,:,ch]>BIT_MIDPOINT).astype(np.uint32)<<(shift+ch)
    return np.where(certain&np.isin(code,list(known)),code,0)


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
        table={entry['code']:entry['id'] for entry in page.evaluate(PROBE)}
        result=rgb,dominant_ids(page,height,width,table),table
        return (*result,alpha) if source_alpha else result
