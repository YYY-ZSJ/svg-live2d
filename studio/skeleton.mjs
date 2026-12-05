import {at, invert, mul, rotate, unit} from './geometry.mjs';

const degrees = radians => radians * 180 / Math.PI;
const angleOf = p => degrees(Math.atan2(p[1],p[0]));
const shortest = angle => ((angle + 180) % 360 + 360) % 360 - 180;
const clamp = (n,lo,hi) => Math.min(hi,Math.max(lo,n));

export function orderedBones(bones) {
  const byId=new Map(bones.map(b=>[b.id,b])), done=new Set(), pending=new Set(), result=[];
  function visit(bone) {
    if (done.has(bone.id)) return;
    if (pending.has(bone.id)) throw Error('骨骼父级循环 '+bone.id);
    pending.add(bone.id);
    if (bone.parent!=null) {
      const parent=byId.get(bone.parent);
      if (!parent) throw Error('找不到父骨 '+bone.parent);
      visit(parent);
    }
    pending.delete(bone.id); done.add(bone.id); result.push(bone);
  }
  bones.forEach(visit);
  return result;
}

export function driverValue(drivers,pose,parameters) {
  return (drivers??[]).reduce((n,d)=>{
    const rest=d.rest??parameters[d.parameter]?.default??0;
    return n+((pose[d.parameter]??rest)-rest)*d.gain;
  },0);
}

function forward(bones,local) {
  const result=new Map();
  for (const b of bones) {
    const p=local.get(b.id), matrix=rotate([0,0],p.angle);
    matrix[4]=p.x; matrix[5]=p.y;
    result.set(b.id,mul(result.get(b.parent)??unit,matrix));
  }
  return result;
}

function solveIK(c,byId,local,world,pose,params) {
  const [firstId,secondId]=c.bones, first=byId.get(firstId), a=local.get(firstId);
  const target=c.targetBone?at(world.get(c.targetBone),c.target??[0,0]):[...c.target];
  target[0]+=driverValue(c.drivers?.x,pose,params); target[1]+=driverValue(c.drivers?.y,pose,params);
  const [tx,ty]=at(invert(world.get(first.parent)??unit),target);
  const direction=[tx-a.x,ty-a.y], bearing=angleOf(direction), mix=c.mix??1;
  if (!secondId) {
    if (Math.hypot(...direction)>1e-10) a.angle+=shortest(bearing-a.angle)*mix;
    return target;
  }
  const second=byId.get(secondId), b=local.get(secondId), link=Math.hypot(b.x,b.y);
  if (link<=1e-9) throw Error('IK 的两个骨根重合 '+c.id);
  const tip=second.length, d=Math.hypot(...direction);
  const elbow=(c.bend??1)*Math.acos(clamp((d*d-link*link-tip*tip)/(2*link*tip),-1,1));
  const bendBase=angleOf([b.x,b.y]);
  const shoulder=bearing-degrees(Math.atan2(tip*Math.sin(elbow),link+tip*Math.cos(elbow)))-bendBase;
  a.angle+=shortest(shoulder-a.angle)*mix;
  b.angle+=shortest(bendBase+degrees(elbow)-b.angle)*mix;
  return target;
}

// Locals are in the parent bone's rest coordinates. Bind inverses never include posed parents.
export function makeSkeleton(rig) {
  const bones=orderedBones(rig.bones??[]), byId=new Map(bones.map(b=>[b.id,b]));
  const bind=forward(bones,byId), inverseBind=new Map([...bind].map(([id,m])=>[id,invert(m)]));
  return pose=>{
    const local=new Map();
    for (const b of bones) {
      const p={};
      for (const name of ['x','y','angle']) p[name]=b[name]+driverValue(b.drivers?.[name],pose,rig.parameters);
      local.set(b.id,p);
    }
    let world=forward(bones,local);
    const targets=new Map();
    for (const c of rig.constraints??[]) {
      if (c.type==='ik') targets.set(c.id,solveIK(c,byId,local,world,pose,rig.parameters));
      if (c.type==='limit') {
        const bone=local.get(c.bone); bone.angle=clamp(bone.angle,c.min,c.max);
      }
      if (c.type==='copy') {
        const a=local.get(c.bone),b=local.get(c.from), mix=c.mix??1;
        for (const key of c.channels??['angle']) {
          const difference=b[key]+(c.offset?.[key]??0)-a[key];
          a[key]+=(key==='angle'?shortest(difference):difference)*mix;
        }
      }
      world=forward(bones,local);
    }
    const delta=new Map(),errors={};
    for (const [id,m] of world) delta.set(id,mul(m,inverseBind.get(id)));
    for (const c of rig.constraints??[]) if (c.type==='ik') {
      const id=c.bones.at(-1),tip=at(world.get(id),[byId.get(id).length,0]),target=targets.get(c.id);
      errors[c.id]=Math.hypot(tip[0]-target[0],tip[1]-target[1]);
    }
    return {world,delta,errors};
  };
}

export function weightedMatrix(weights,deltas) {
  const m=[0,0,0,0,0,0]; let sum=0;
  for (const [id,weight] of Object.entries(weights)) {
    const delta=deltas.get(id);
    if (!delta) throw Error('权重引用缺失骨骼 '+id);
    for (let j=0;j<6;j++) m[j]+=weight*delta[j];
    sum+=weight;
  }
  if (!(sum>0)) throw Error('权重总和必须为正');
  return m.map(v=>v/sum);
}

// Set an absolute influence while preserving the ratios of the other bones.
export function paintWeight(prior,id,weight) {
  if (!(Number.isFinite(weight)&&weight>=0&&weight<=1)) throw Error('权重必须位于 0 到 1');
  const rest=Object.entries(prior??{}).filter(([bone,w])=>bone!==id&&w>0);
  if (!rest.length && weight!==1) throw Error('请先增加另一根骨的非零权重');
  const sum=rest.reduce((n,[,w])=>n+w,0);
  return Object.fromEntries([...rest.map(([bone,w])=>[bone,w*(1-weight)/sum]),[id,weight]].filter(([,w])=>w>0));
}

// Inverse squared distance to finite bone segments. Only the requested bones participate.
export function automaticWeights(bones,points,{bones:ids,falloff=2,influences=4}={}) {
  const ordered=orderedBones(bones),bind=forward(ordered,new Map(bones.map(b=>[b.id,b])));
  const segments=ordered.filter(b=>!ids||ids.includes(b.id)).map(b=>{
    const m=bind.get(b.id); return {id:b.id,a:at(m,[0,0]),b:at(m,[b.length,0])};
  });
  if (!segments.length) throw Error('自动权重需要至少一根骨骼');
  return points.map(([x,y])=>{
    const distances=segments.map(({id,a,b})=>{
      const dx=b[0]-a[0],dy=b[1]-a[1],t=clamp(((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy),0,1);
      return [id,Math.hypot(x-a[0]-t*dx,y-a[1]-t*dy)];
    }).sort((a,b)=>a[1]-b[1]||a[0].localeCompare(b[0])).slice(0,influences);
    const zero=distances.filter(p=>p[1]<=1e-8);
    if (zero.length) return Object.fromEntries(zero.map(([id])=>[id,1/zero.length]));
    const terms=distances.map(([id,d])=>[id,(distances[0][1]/d)**falloff]);
    const total=terms.reduce((n,p)=>n+p[1],0);
    return Object.fromEntries(terms.map(([id,w])=>[id,w/total]));
  });
}
