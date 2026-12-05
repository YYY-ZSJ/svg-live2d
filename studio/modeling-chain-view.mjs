import {at} from './geometry.mjs';
import {element} from './svg-dom.mjs';

// Source geometry and bones use the same root coordinates. Marker radii follow the view, not the model.
export function scenePoint(svg,event) {
  const p=new DOMPoint(event.clientX,event.clientY).matrixTransform(svg.getScreenCTM().inverse());
  return [p.x,p.y];
}

export function alignBoneOverlay(overlay,group,art){
  const m=overlay.getScreenCTM().inverse().multiply(art.getScreenCTM());
  group.setAttribute('transform','matrix('+[m.a,m.b,m.c,m.d,m.e,m.f].join(' ')+')');
}

export function boneStrokes(group){
  const lines=new Map();
  return (bones,getMatrix,chosen=[])=>{
    const ids=new Set(bones.map(b=>b.id));
    for(const [id,line] of lines)if(!ids.has(id)){line.remove();lines.delete(id);}
    for(const b of bones){
      const m=getMatrix(b.id);if(!m)continue;
      let line=lines.get(b.id);
      if(!line){
        line=element('line',{'data-bone-line':b.id,'stroke-linecap':'round','vector-effect':'non-scaling-stroke','pointer-events':'none'});
        lines.set(b.id,line);group.append(line);
      }
      const [x,y]=at(m,[b.length,0]),selected=chosen.includes(b.id);
      for(const [k,v] of Object.entries({x1:m[4],y1:m[5],x2:x,y2:y,stroke:selected?'#007d89':'#65686e','stroke-width':selected?3.5:1.4}))
        if(line.getAttribute(k)!==String(v))line.setAttribute(k,v);
    }
  };
}

export function sceneScale(svg){const m=svg.getScreenCTM();return 1/Math.max(1e-6,Math.hypot(m.a,m.b));}
