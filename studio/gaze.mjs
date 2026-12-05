import {invert,mul} from './geometry.mjs';
import {element,transform,wrap} from './svg-dom.mjs';

function axisDistance(value,p,travel){
  const rest=p.default??Math.max(p.min,Math.min(0,p.max)),delta=value-rest;
  if(!delta)return 0;
  return travel*delta/(delta>0?p.max-rest:rest-p.min);
}
export function mountGaze(rig,get,defs,fresh){
  const eyes=rig.eyes??[],list=(rig.gazes??[]).map(rule=>{
    const eye=eyes.find(e=>e.surface===rule.surface),white=get(eye.aperture),basis=white.getScreenCTM();
    const clips=new Map(),points=[];
    for(const id of [...eye.members.iris,...eye.members.light]){
      const part=get(id),window=wrap(part),moving=wrap(part),m=window.getScreenCTM().inverse().multiply(basis);
      const toParent=[m.a,m.b,m.c,m.d,m.e,m.f],key=toParent.join(',');
      if(!clips.has(key)){
        const clipId=fresh(),clip=element('clipPath',{id:clipId,clipPathUnits:'userSpaceOnUse'});
        const aperture=element('path',{d:white.getAttribute('d'),'clip-rule':getComputedStyle(white).fillRule});
        transform(aperture,toParent);clip.append(aperture);defs.append(clip);clips.set(key,clipId);
      }
      points.push({window,moving,toParent,fromParent:invert(toParent),clip:clips.get(key)});
    }
    return {rule,points};
  });
  return pose=>{
    const positions={};
    for(const {rule:r,points} of list){
      const dx=axisDistance(pose[r.x],rig.parameters[r.x],r.travel[0]),dy=axisDistance(pose[r.y],rig.parameters[r.y],r.travel[1]);
      const active=dx!==0||dy!==0;
      for(const p of points){
        if(active)p.window.setAttribute('clip-path','url(#'+p.clip+')');else p.window.removeAttribute('clip-path');
        if(active)transform(p.moving,mul(p.toParent,mul([1,0,0,1,dx,dy],p.fromParent)));else p.moving.removeAttribute('transform');
      }
      positions[r.surface]=[dx,dy];
    }
    return positions;
  };
}
