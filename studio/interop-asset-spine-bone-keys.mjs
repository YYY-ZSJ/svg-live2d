import {rad} from './geometry.mjs';
import {shortest} from './skeleton-transform.mjs';
import {boneTracks} from './pose-bake.mjs';
import {scalarKeys} from './key-reduction.mjs';
import {forwardSteps} from './interop-spine-tracks.mjs';
import {boneIssue} from './interop-asset-spine-bone-plan.mjs';

const cos=a=>Math.cos(rad(a));
const precision=1e-11;

// Studio's Y scale is the perpendicular component, whereas Spine interpolates
// the full length of the second axis. Its local rotation keys are linear too.
function spineLocal([[a,p],[b,q]],_,t){
  const u=(t-a)/(b-a),lerp=(x,y)=>x+u*(y-x);
  const shear=lerp(p[5],q[5]);
  return [lerp(p[0],q[0]),lerp(p[1],q[1]),p[2]+u*shortest(q[2]-p[2]),lerp(p[3],q[3]),
    lerp(p[4]/cos(p[5]),q[4]/cos(q[5]))*cos(shear),shear];
}

function rowsFor(b,keys){
  const sx=b.scaleX??1,sy=b.scaleY??1,shear=b.shear??0;
  let angle=b.angle;
  const frames=keys.map(([time,v,curve])=>{
    // A continuous turn may cross the signed representation at ±180°.
    angle+=shortest(v[2]-angle);
    return {time,x:v[0],y:v[1],angle,scaleX:v[3]/sx,scaleY:v[4]/cos(v[5])*cos(shear)/sy,
      shearY:shear-v[5],hold:curve==='linear'?undefined:curve};
  });
  const rows=[];
  function append(kind,channel,rest){
    if(frames.every(f=>Math.abs(f[channel]-rest)<=precision))return;
    const raw=scalarKeys(frames,f=>f[channel],precision);
    const keys=forwardSteps(raw);
    if(keys.some(([t,v],i)=>!Number.isFinite(Math.fround(v))||i&&Math.fround(t)<=Math.fround(keys[i-1][0])))
      throw boneIssue(b.id+'/'+channel+' 的数值或键时刻超出单精度范围','请降低该通道幅度或拉开重叠的动作切换');
    rows.push({kind,target:b.id,channel,keys});
  }
  for(const key of ['x','y','angle'])append('bone',key,b[key]);
  for(const key of ['scaleX','scaleY','shearY'])append('projection',key,key==='shearY'?0:1);
  if(!rows.length)rows.push({kind:'bone',target:b.id,channel:'angle',keys:[[0,b.angle],[frames.at(-1).time,b.angle]]});
  return rows;
}

export function boneKeys(model,frames,targets,tolerance){
  const bones=new Map(model.rig.bones.map(b=>[b.id,b]));
  const aligned=frames.map(f=>f.encoded===undefined?f:{...f,time:f.encoded});
  const locals=boneTracks(model,aligned,[...targets],'local',tolerance,spineLocal);
  return locals.flatMap(r=>rowsFor(bones.get(r.target),r.keys));
}
