import {at,invert,mul,unit} from './geometry.mjs';
import {pathTargets} from './skeleton-path.mjs';
import {affineDefaults,aimWorld,axisSigns,axisVectorInverse,bearing,boneChannels,boneWorld,checkTwoBoneAffine,degrees,inheritedAxes,relativeBone,shortest} from './skeleton-transform.mjs';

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

function forward(bones,local,signs,applyPath) {
  const result=new Map();
  for (const b of bones) {
    const p=local.get(b.id),parent=result.get(b.parent)??unit;
    const axes=inheritedAxes(parent,b.inherit,signs.get(b.parent));
    if(applyPath)applyPath(b,p,parent,axes);
    try {result.set(b.id,boneWorld(parent,axes,p));}
    catch(error){throw Error(error.message+' '+b.id);}
  }
  return result;
}

export function reparentBone(bones,id,parent,keepWorld=true) {
  const ordered=orderedBones(bones),byId=new Map(ordered.map(b=>[b.id,b])),bone=byId.get(id);
  if(!bone||parent!==null&&!byId.has(parent)||typeof keepWorld!=='boolean')throw Error('请指定存在的骨骼与新运动父骨；根骨使用 null');
  for(let b=byId.get(parent);b;b=byId.get(b.parent))if(b.id===id)throw Error('运动父骨不可位于自己的子树中');
  if(!keepWorld||parent===(bone.parent??null))return {...bone,parent};
  const signs=axisSigns(ordered),rest=forward(ordered,byId,signs);
  return relativeBone(bone,parent,rest.get(parent)??unit,rest.get(id),signs.get(id),signs.get(parent)??1);
}

function targetOf(c,world,pose,params) {
  const target=c.targetBone?at(world.get(c.targetBone),c.target??[0,0]):[...c.target];
  return [target[0]+driverValue(c.drivers?.x,pose,params),target[1]+driverValue(c.drivers?.y,pose,params)];
}

function solveIK(c,byId,local,world,target,signs) {
  const [firstId,secondId]=c.bones, first=byId.get(firstId), a=local.get(firstId);
  const parent=world.get(first.parent)??unit,axes=inheritedAxes(parent,first.inherit,signs.get(first.parent));
  const origin=world.get(firstId),dx=target[0]-origin[4],dy=target[1]-origin[5],mix=c.mix??1;
  if (!secondId) {
    if(Math.hypot(dx,dy)>1e-10)aimWorld(a,axes,bearing([dx,dy]),mix);
    return;
  }
  const second=byId.get(secondId), b=local.get(secondId), link=Math.hypot(b.x,b.y);
  if (link<=1e-9) throw Error('IK 的两个骨根重合 '+c.id);
  const direction=axisVectorInverse(axes,dx,dy);
  const tip=second.length*Math.abs(b.scaleX),d=Math.hypot(...direction)/Math.abs(a.scaleX);
  const elbow=(c.bend??1)*Math.acos(clamp((d*d-link*link-tip*tip)/(2*link*tip),-1,1));
  const secondAngle=Math.atan2(b.y,b.x)+elbow;
  const shoulder=bearing(direction)-bearing([a.scaleX*(b.x+tip*Math.cos(secondAngle)),a.scaleY*(b.y+tip*Math.sin(secondAngle))]);
  a.angle+=shortest(shoulder-a.angle)*mix;
  b.angle+=shortest(degrees(secondAngle)-(b.scaleX<0?180:0)-b.angle)*mix;
}

const distance=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1]);
function ikState(c,byId,world,target){
  const end=c.bones.at(-1),tip=at(world.get(end),[byId.get(end).length,0]);
  return {target,tip,error:distance(tip,target)};
}

// An ordered pass may move an earlier goal or effector through any of its ancestors.
// Compile affected observers once; independent constraints incur no per-pose IK measurements.
function constraintSchedule(list,byId){
  const watch=new Map();
  return list.map((rule,order)=>{
    const written=rule.bones??[rule.bone],earlier=new Set();
    for(const id of written)for(const observer of watch.get(id)??[])earlier.add(observer);
    if(rule.type==='ik')for(const id of [rule.bones.at(-1),rule.targetBone]){
      for(let bone=byId.get(id);bone;bone=byId.get(bone.parent)){
        if(!watch.has(bone.id))watch.set(bone.id,new Set());watch.get(bone.id).add(rule);
      }
    }
    return {rule,order,earlier};
  });
}

function copyTransform(c,byId,local,world,signs){
  const follower=local.get(c.bone),mix=c.mix??1,channels=c.channels??['angle'];
  if(mix===0)return;
  if(c.space==='world'){
    const current=world.get(c.bone),source=world.get(c.from),parent=world.get(byId.get(c.bone).parent)??unit;
    if(channels.includes('x')||channels.includes('y')){
      const point=[current[4],current[5]];
      for(const [i,name] of ['x','y'].entries())if(channels.includes(name))point[i]+=(source[4+i]+(c.offset?.[name]??0)-point[i])*mix;
      [follower.x,follower.y]=at(invert(parent),point);
    }
    if(channels.includes('angle')){
      const bone=byId.get(c.bone),axes=inheritedAxes(parent,bone.inherit,signs.get(bone.parent));
      aimWorld(follower,axes,bearing(source)+(c.offset?.angle??0),mix);
    }
    return;
  }
  const source=local.get(c.from);
  for(const name of channels){
    const difference=source[name]+(c.offset?.[name]??0)-follower[name];
    follower[name]+=(name==='angle'?shortest(difference):difference)*mix;
  }
}

// Locals are in the parent bone's rest coordinates. Bind inverses never include posed parents.
export function makeSkeleton(rig,resolvePath) {
  const bones=orderedBones(rig.bones??[]), byId=new Map(bones.map(b=>[b.id,b]));
  const signs=axisSigns(bones),bind=forward(bones,byId,signs),inverseBind=new Map([...bind].map(([id,m])=>[id,invert(m)]));
  const schedule=constraintSchedule(rig.constraints??[],byId);
  for(const {rule:c} of schedule)if(c.type==='ik'&&c.bones.length===2)checkTwoBoneAffine(byId.get(c.bones[0]),byId.get(c.bones[1]),rig.parameters);
  return pose=>{
    const local=new Map();
    for (const b of bones) {
      const p={};
      for(const name of boneChannels)p[name]=(b[name]??affineDefaults[name])+driverValue(b.drivers?.[name],pose,rig.parameters);
      local.set(b.id,p);
    }
    let world=forward(bones,local,signs);
    const reports=new Map(),paths=new Map(),driver=ds=>driverValue(ds,pose,rig.parameters);
    for (const {rule:c,order,earlier} of schedule) {
      const goal=c.type==='ik'?targetOf(c,world,pose,rig.parameters):null;
      if (goal) solveIK(c,byId,local,world,goal,signs);
      if (c.type==='limit') {
        const bone=local.get(c.bone);bone.angle+=(clamp(bone.angle,c.min,c.max)-bone.angle)*(c.mix??1);
      }
      if(c.type==='copy')copyTransform(c,byId,local,world,signs);
      let path;
      if(c.type==='path'){
        if(!resolvePath)throw Error('路径约束缺少源 SVG 几何 '+c.path);
        const guide=resolvePath(c,id=>mul(world.get(id),inverseBind.get(id)));
        path=pathTargets(c,guide,byId,driver);paths.set(c.id,path.report);
      }
      world=forward(bones,local,signs,path?.apply);
      if(goal){const atSolve=ikState(c,byId,world,goal);reports.set(c.id,{order,atSolve,final:atSolve,changedBy:[]});}
      for(const rule of earlier){
        const r=reports.get(rule.id),final=ikState(rule,byId,world,targetOf(rule,world,pose,rig.parameters));
        const tipShift=distance(r.final.tip,final.tip),targetShift=distance(r.final.target,final.target);
        const noise=32*Number.EPSILON*Math.max(1,...final.tip.map(Math.abs),...final.target.map(Math.abs));
        if(tipShift>noise||targetShift>noise)r.changedBy.push({id:c.id,order,tipShift,targetShift,error:final.error});
        r.final=final;
      }
    }
    const delta=new Map(),errors=Object.fromEntries([...reports].map(([id,r])=>[id,r.final.error]));
    for (const [id,m] of world) delta.set(id,mul(m,inverseBind.get(id)));
    return {world,delta,axisSigns:signs,errors,ik:Object.fromEntries(reports),paths:Object.fromEntries(paths)};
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
  const ordered=orderedBones(bones),bind=forward(ordered,new Map(bones.map(b=>[b.id,b])),axisSigns(ordered));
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
