import {rad} from './geometry.mjs';
import {degrees} from './skeleton-transform.mjs';
import {transition,advance,physicsHz} from './dynamics-solver.mjs';

const between=(x,a,b)=>Number.isFinite(x)&&x>=a&&x<=b;
const pair=v=>Array.isArray(v)&&v.length===2&&v.every(Number.isFinite);
export const forceChannels=['angle','x','y','windX','windY','gravityX','gravityY'];
export const rodDefaults={length:30,frequency:2.4,damping:.65,mass:1,gain:1,rest:0,limit:65,inertia:.75,channel:'angle'};
export function segmentOutputs(segment){
  if(segment.outputs===undefined)return [segment];
  if(!Array.isArray(segment.outputs)||segment.output!=null)throw Error('摆段只能使用单输出或输出列表其中一种格式');
  return segment.outputs;
}

export function pendulumOutputIds(chains){
  return (chains??[]).flatMap(chain=>(chain.segments??[]).flatMap(segmentOutputs).map(r=>r.output));
}

export function validatePlanar(chain,params){
  if(!pair(chain.wind)||!pair(chain.gravity)||!Array.isArray(chain.inputs)||!chain.inputs.length||
      !['cycle','rest'].includes(chain.initial??'rest')||!between(chain.warmup??0,0,30))throw Error('二维摆链需要风、重力、初态和输入列表');
  for(const i of chain.inputs){
    if(!Object.hasOwn(params,i.parameter)||!forceChannels.includes(i.channel)||!Number.isFinite(i.gain)||
      (i.center!==undefined&&!Number.isFinite(i.center)))throw Error('摆链输入通道或增益无效');
  }
  let count=0;
  for(const item of chain.segments){
    const r={...rodDefaults,...item};
    if(!between(r.length,.1,10000)||!between(r.frequency,.1,physicsHz/6)||!between(r.damping,.02,5)||!between(r.mass,.01,100)||
      !between(r.limit,.1,180)||!between(r.inertia,0,1)||!Number.isFinite(r.rest))throw Error('二维摆链长度、弹性或角度限制无效 '+chain.id);
    for(const {output,gain=1,channel='angle'} of segmentOutputs(item)){
      if(!Number.isFinite(gain)||!['angle','relative','x','y'].includes(channel))throw Error('二维摆链输出方式无效 '+output);
      count++;
    }
  }
  if(!count)throw Error('摆链至少需要一项输出');
}

export function drivingForces(chain,params,pose){
  const a={x:0,y:0,angle:0,windX:chain.wind[0],windY:chain.wind[1],gravityX:chain.gravity[0],gravityY:chain.gravity[1]};
  for(const i of chain.inputs){
    const rest=i.center??params[i.parameter].default??0;
    a[i.channel]+=((pose[i.parameter]??rest)-rest)*i.gain;
  }
  return a;
}

// SVG positive Y points down. The angle is measured from the downward vertical.
function end(parent,angle,length,rate,rest){
  const x=-length*Math.sin(angle),y=length*Math.cos(angle);
  return {angle,rate,rest,x:parent.x+x,y:parent.y+y,vx:parent.vx-y*rate,vy:parent.vy+x*rate};
}
function stepRod(old,parent,rod,forces,seconds,rest){
  const target=parent.angle+rad(rod.rest);
  if(!old||!seconds)return end(parent,target,rod.length,0,rest);
  const {length,inertia}=rod,w=2*Math.PI*rod.frequency,c=Math.cos(old.angle),s=Math.sin(old.angle);
  // The tangent component of pivot velocity contributes to swing. Radial velocity is absorbed by the rod.
  const relative=((parent.vx-old.vx)*c+(parent.vy-old.vy)*s)/length;
  const speed=old.rate+inertia*(relative-old.rate);
  const ax=forces.gravityX+forces.windX/rod.mass,ay=forces.gravityY+forces.windY/rod.mass;
  const torque=-(ax*c+ay*s)/length;
  const q=target+torque/(w*w),prev=q-parent.rate*seconds;
  const H=seconds===1/physicsHz?rod.step:transition(w,rod.damping,seconds);
  let [angle,rate]=advance([old.angle,speed],prev,q,seconds,H,2*rod.damping/w);
  const limit=rad(rod.limit);
  if(Math.abs(angle-target)>limit){
    const side=Math.sign(angle-target);
    angle=target+side*limit;
    if(side*(rate-parent.rate)>0)rate=parent.rate;
  }
  return end(parent,angle,length,rate,rest);
}

export function planarSolver(chain,params){
  let rest=0;
  const rods=chain.segments.map(s=>{
    const row={...rodDefaults,...s};
    rest+=rad(row.rest);
    const outputs=segmentOutputs(s).map(({output,channel='angle',gain=1})=>({output,channel,gain,p:params[output]}));
    return {...row,outputs,base:rest,step:transition(2*Math.PI*row.frequency,row.damping,1/physicsHz)};
  });
  function step(previous,forces,seconds){
    const old=previous?.[0],angle=rad(forces.angle),moving=old&&seconds>0;
    const joints=[{angle,x:forces.x,y:forces.y,rate:moving?(angle-old.angle)/seconds:0,rest:0,
      vx:moving?(forces.x-old.x)/seconds:0,vy:moving?(forces.y-old.y)/seconds:0}];
    for(const [i,rod] of rods.entries())joints.push(stepRod(previous?.[i+1],joints[i],rod,forces,seconds,rod.base));
    return joints;
  }
  function output(state,pose,weight){
    for(const [i,r] of rods.entries()){
      const j=state[i+1],parent=state[i];
      for(const {output,channel,gain,p} of r.outputs){
        let v=degrees(j.angle-j.rest);
        if(channel==='relative')v=degrees(j.angle-parent.angle)-r.rest;
        if(channel==='x')v=j.x-parent.x+r.length*Math.sin(j.rest);
        if(channel==='y')v=j.y-parent.y-r.length*Math.cos(j.rest);
        const value=(p.default??0)+v*gain*weight;
        pose[output]=Math.min(p.max,Math.max(p.min,value));
      }
    }
  }
  return {step,output};
}
