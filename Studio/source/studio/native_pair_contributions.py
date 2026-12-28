"""Local measurements in the original composition when other objects have effects."""
import numpy as np
from ridge_paint import MIN_COMPOSITED_CHANGE,composed
from vision_capture import pixels
from vision_ink_companions import ALPHA


def paint_coverage(page,target,original):
    page.evaluate('id=>nativePaint.hide(id)',target)
    try:visible=np.max(np.abs(original-composed(page)),axis=2)>=MIN_COMPOSITED_CHANGE
    finally:page.evaluate('()=>nativePaint.hide(null)')
    page.evaluate('id=>inkAlone(id)',target)
    try:solid=composed(page)[:,:,3]>=ALPHA
    finally:page.evaluate('()=>inkAlone(null)')
    style=page.evaluate('id=>document.getElementById(id).getAttribute("style")',target)
    try:
        page.evaluate('id=>nativePaint.tint(id,0)',target);black=pixels(page).astype(np.int16)
        page.evaluate('id=>nativePaint.tint(id,7)',target);white=pixels(page).astype(np.int16)
    finally:
        page.evaluate("""([id,style])=>{const p=document.getElementById(id);
          if(style===null)p.removeAttribute('style');else p.setAttribute('style',style);}""",[target,style])
    return solid,visible&(np.min(white-black,axis=2)>=ALPHA)


def intersecting_fill_edges(page,candidates,sides):
    # Exact fill membership is only a cheap rejection test. All retained owners are measured in the author composition.
    probes=[np.stack((pos[valid],neg[valid]),axis=1).tolist() for valid,pos,neg in sides]
    return page.evaluate("""([ids,probes])=>ids.filter(id=>{
      const path=document.getElementById(id),inverse=path.getScreenCTM()?.inverse();
      if(!inverse||!Number.isFinite(inverse.a))return false;
      for(let n=path;n?.namespaceURI===path.namespaceURI;n=n.parentElement){
        const s=getComputedStyle(n);if(s.clipPath!=='none'||s.maskImage!=='none')return true;
      }
      const box=path.getBoundingClientRect();
      function inside([x,y]){
        if(x<box.left||x>box.right||y<box.top||y>box.bottom)return false;
        return path.isPointInFill(new DOMPoint(x,y).matrixTransform(inverse));
      }
      return probes.some(side=>side.some(([a,b])=>inside(a)!==inside(b)));
    })""",[candidates,probes])
