import {at,closedLidMatrix,mix,smooth,unit} from './geometry.mjs';
import {element,transform,wrap} from './svg-dom.mjs';

// Read the true lower boundary from the author's editable sclera. Rebuilt when the drawing changes.
function lowerBoundary(path) {
  const b=path.getBBox(), x0=Math.floor(b.x)-1,y0=Math.floor(b.y)-1;
  const canvas=document.createElement('canvas');
  canvas.width=Math.ceil(b.width)+4;canvas.height=Math.ceil(b.height)+4;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  ctx.translate(-x0,-y0);ctx.fill(new Path2D(path.getAttribute('d')));
  const {data}=ctx.getImageData(0,0,canvas.width,canvas.height), pts=[];
  for(let x=0;x<canvas.width;x++) {
    for(let y=canvas.height-1;y>=0;y--) {
      if(data[(y*canvas.width+x)*4+3]>30) {pts.push([x+x0+.5,y+y0+1]);break;}
    }
  }
  if(pts.length<2) throw Error('眼白没有可用的开口');
  return pts;
}
function heightAt(pts,x) {
  let i=1;while(i<pts.length-1 && x>pts[i][0]) i++;
  const [a,b]=pts.slice(i-1,i+1);
  return mix(a[1],b[1],Math.max(0,Math.min(1,(x-a[0])/(b[0]-a[0]))));
}
export function bindEye(def, get, defs, id) {
  const m=def.members, lower=lowerBoundary(get(def.aperture)), closed=closedLidMatrix(def.closedAnchors);
  const clip=element('clipPath',{id,clipPathUnits:'userSpaceOnUse'}), windowPath=element('path');
  clip.append(windowPath);defs.append(clip);
  const bind=ids=>ids.map(name=>wrap(get(name)));
  const eyeball=bind([...m.white,...m.iris,...m.light]), upper=bind(m.upper), lowerLash=bind(m.lower), brow=bind(m.brow);
  const xMin=Math.min(lower[0][0],def.restUpper[0][0])-2,xMax=Math.max(lower.at(-1)[0],def.restUpper.at(-1)[0])+2;
  const columns=Array.from({length:Math.ceil(xMax-xMin)+1},(_,i)=>{
    const x=xMin+i, top=heightAt(def.restUpper,x);
    return [x,top,heightAt(lower,x),at(closed,[x,top])[1]];
  });
  let previous;
  return function draw(k) {
    if(k===previous) return; previous=k;
    const upperProgress=1-Math.pow(1-k,1.28), lowerProgress=k**2.05;
    for(const el of upper) transform(el,unit.map((v,i)=>mix(v,closed[i],upperProgress)));
    for(const el of lowerLash) {
      transform(el,[1,0,0,1,0,-(lower[Math.floor(lower.length/2)][1]-columns[Math.floor(columns.length/2)][3])*lowerProgress]);
      if(k) el.setAttribute('opacity',1-smooth((k-.35)/.61)); else el.removeAttribute('opacity');
    }
    for(const el of brow) transform(el,[1,0,0,1,0,1.3*k]);
    for(const el of eyeball) {
      if(k) el.setAttribute('clip-path','url(#'+id+')');else el.removeAttribute('clip-path');
    }
    if(!k) return;
    if(k>=1) {windowPath.setAttribute('d','M0 0Z');return;}
    const hi=[],lo=[],pad=2.5*(1-k);
    for(const [x,t,b,end] of columns) {
      const bottom=mix(b,end,lowerProgress)+pad;
      hi.push([x,Math.min(bottom,mix(t,end,upperProgress)-pad)]);lo.push([x,bottom]);
    }
    windowPath.setAttribute('d','M'+hi.concat(lo.reverse()).map(p=>p[0]+','+p[1].toFixed(3)).join('L')+'Z');
  };
}
