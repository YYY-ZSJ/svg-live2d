import {elementPath} from './mesh-shape-path.mjs';
import {element,transform,wrap} from './svg-dom.mjs';

function axisDistance(value,p,travel){
  const rest=p.default??Math.max(p.min,Math.min(0,p.max)),delta=value-rest;
  if(!delta)return 0;
  return travel*delta/(delta>0?p.max-rest:rest-p.min);
}
export function gazeOffset(r,parameters,pose){
  return r?[axisDistance(pose[r.x],parameters[r.x],r.travel[0]),axisDistance(pose[r.y],parameters[r.y],r.travel[1])]:[0,0];
}
const basisTolerance=1e-7;
export function eyeSpace(window,basis){
  const parent=window.getScreenCTM();
  if(!basis||!parent||parent.a*parent.d===parent.b*parent.c)return null;
  const m=parent.inverse().multiply(basis);
  // A nearly singular relative space cannot be inverted for the lash transform.
  return Math.abs(m.a*m.d-m.b*m.c)<1e-9?null:[m.a,m.b,m.c,m.d,m.e,m.f];
}

function place(point,[dx,dy],space,clip){
  const {window,moving}=point;
  if(clip)window.setAttribute('clip-path','url(#'+point.clip.id+')');
  else window.removeAttribute('clip-path');
  if(!moving)return;
  if(!dx&&!dy){moving.removeAttribute('transform');return;}
  const [a,b,c,d]=space;
  transform(moving,[1,0,0,1,a*dx+c*dy,b*dx+d*dy]);
}

function bindWindow(eye,rule,live,get,defs,fresh){
  const white=get(eye.aperture),basis=white.getScreenCTM(),rest=elementPath(white);
  const clips=new Map(),points=[];
  for(const id of [...eye.members.iris,...eye.members.light]){
    const part=get(id),window=wrap(part),moving=rule?wrap(part):null;
    const space=eyeSpace(window,basis);
    if(!space)throw Error('眼窗静止坐标系退化 '+id);
    // Separate parents may coincide at rest and diverge on the next frame.
    const key=live?id:space.join(',');
    if(!clips.has(key)){
      const id=fresh(),clip=element('clipPath',{id,clipPathUnits:'userSpaceOnUse'});
      const path=element('path',{d:rest,'clip-rule':getComputedStyle(white).fillRule});
      transform(path,space);clip.append(path);defs.append(clip);clips.set(key,{id,path});
    }
    points.push({window,moving,space,clip:clips.get(key)});
  }
  return {white,rest,rule,points,live};
}

function refreshWindow({white,rest,points},offset){
  const d=elementPath(white),basis=white.getScreenCTM();
  const spaces=points.map(p=>eyeSpace(p.window,basis));
  for(const [i,point] of points.entries()){
    const space=spaces[i],{path}=point.clip;
    if(!space){
      // A keyed zero scale collapses the window. Never reuse the previous aperture.
      path.setAttribute('d','M0 0Z');
      place(point,[0,0],point.space,true);
      continue;
    }
    const changed=space.some((n,j)=>Math.abs(n-point.space[j])>basisTolerance);
    if(path.getAttribute('d')!==d)path.setAttribute('d',d);
    transform(path,space);
    place(point,offset,space,offset[0]!==0||offset[1]!==0||d!==rest||changed);
  }
}

export function mountGaze(rig,get,defs,fresh,animated=new Set(rig.outlines?.map(f=>f.target))){
  const rules=new Map(rig.gazes?.map(rule=>[rule.surface,rule]));
  const list=[];
  for(const eye of rig.eyes??[]){
    const rule=rules.get(eye.surface),live=animated.has(eye.aperture);
    if(rule||live&&(eye.members.iris.length||eye.members.light.length))
      list.push(bindWindow(eye,rule,live,get,defs,fresh));
  }
  function draw(pose){
    const positions={};
    for(const {rule,points,live} of list){
      if(!rule)continue;
      const offset=gazeOffset(rule,rig.parameters,pose);
      if(!live)for(const p of points)place(p,offset,p.space,offset[0]!==0||offset[1]!==0);
      positions[rule.surface]=offset;
    }
    return positions;
  }
  const dynamic=list.filter(row=>row.live);
  if(dynamic.length)draw.sync=positions=>{
    for(const eye of dynamic)refreshWindow(eye,eye.rule?positions[eye.rule.surface]:[0,0]);
  };
  return draw;
}
