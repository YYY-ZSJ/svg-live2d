import {capOffset,stepSpring,stepDefaults} from './bone-physics-step.mjs';
import {at,unit,rad} from './geometry.mjs';
import {axisVectorInverse,degrees} from './skeleton-transform.mjs';
import {physicsHz,transition,advance} from './dynamics-solver.mjs';

export const responseChannels=['xMix','yMix','angleMix','scaleXMix','scaleYMix','shearMix'];
export const physicsDefaults={
  ...stepDefaults,frequency:2.2,damping:.48,mass:1,inertia:1,wind:0,gravity:0,forceX:0,forceY:0,
  xMix:0,yMix:0,angleMix:1,scaleXMix:0,scaleYMix:0,shearMix:0,reset:0
};
const ranges={stiffness:[0,Math.ceil((Math.PI*physicsHz)**2)],retention:[0,1],frequency:[.05,physicsHz/2],damping:[.01,10],mass:[.01,100],inertia:[0,2]};
export const physicsChannels=Object.keys(physicsDefaults);
const stepFields=Object.keys(stepDefaults);
export function activePhysicsChannels(c){
  const excluded=c?.solver==='steps'?['frequency','damping']:stepFields;
  return physicsChannels.filter(k=>!excluded.includes(k));
}
export function clampPhysics(channel,value){
  const bounds=responseChannels.includes(channel)?[-1,1]:ranges[channel];
  return bounds?Math.min(bounds[1],Math.max(bounds[0],value)):value;
}

export function checkBonePhysics(c){
  if(c.solver!=null&&!['spring','steps'].includes(c.solver))throw Error('未知骨物理求解方式');
  if(c.rate!=null&&(!Number.isFinite(c.rate)||c.rate<1||c.rate>physicsHz*2))throw Error('物理步率应为 1 至 '+physicsHz*2);
  if(c.speedLimit!=null&&(!Number.isFinite(c.speedLimit)||c.speedLimit<0))throw Error('物理输入速度上限应为非负数');
  if(!['world','parent','bone'].includes(c.space??'world'))throw Error('物理外力空间应为 world、parent 或 bone');
  if(c.tip!=null&&(!Array.isArray(c.tip)||c.tip.length!==2||!c.tip.every(Number.isFinite)||Math.hypot(...c.tip)<1e-6))
    throw Error('物理跟随点应为骨局部坐标中的非零向量');
  for(const [key,fallback] of Object.entries(physicsDefaults)){
    const v=c[key]??fallback;
    if(!Number.isFinite(v)||v!==clampPhysics(key,v))throw Error('骨物理参数无效 '+key);
  }
  for(const name of ['limit','resetDistance'])if(c[name]!=null&&!(Number.isFinite(c[name])&&c[name]>0))throw Error('物理限制和瞬移距离需为正数');
  if(c.initial!=null&&!['rest','cycle'].includes(c.initial))throw Error('物理初态应为 rest 或 cycle');
}

function external(c,parent,world){
  const [a,b,x,y]=c.space==='bone'?world:c.space==='parent'?parent:unit;
  const u=c.forceX/Math.hypot(a,b),v=c.forceY/Math.hypot(x,y);
  return [c.wind+u*a+v*x,c.gravity+u*b+v*y];
}

// Integrate a moving target in world units. Subtract the anchor each tick so a
// change of inertia or rest position cannot inject a large absolute translation.
function simulate(c,tip,force,previous,seconds,limit){
  const reset=!previous||c.reset!==previous.token||
    Math.hypot(tip[0]-previous.tip[0],tip[1]-previous.tip[1])>(c.resetDistance??4*limit);
  const state={tip,force,token:c.reset,offset:[0,0],speed:[0,0],reset};
  if(reset)return state;
  if(!seconds)return {...state,offset:previous.offset,speed:previous.speed};
  const w=2*Math.PI*c.frequency/Math.sqrt(c.mass),k=w*w*c.mass;
  const step=transition(w,c.damping,seconds),drag=2*c.damping/w;
  for(let j=0;j<2;j++){
    const distance=(tip[j]-previous.tip[j])*c.inertia;
    const [p,v]=advance([previous.offset[j],previous.speed[j]],previous.force[j]/k,
      distance+force[j]/k,seconds,step,drag);
    state.offset[j]=p-distance;state.speed[j]=v;
  }
  capOffset(state,limit);
  return state;
}

export function applyBonePhysics(rule,bone,local,frames,clock){
  const c={...physicsDefaults,...rule},world=frames.get(bone.id),parent=frames.get(bone.parent)??unit;
  const point=c.tip??[bone.length,0],tip=at(world,point),force=external(c,parent,world);
  const limit=c.limit??Math.hypot(tip[0]-world[4],tip[1]-world[5]);
  const previous=clock.states.get(c.id);
  const state=c.solver==='steps'
    ?stepSpring(c,tip,[world[4],world[5]],force,previous,clock,limit)
    :simulate(c,tip,force,previous,clock.seconds,limit);
  clock.states.set(c.id,state);
  const [x,y]=axisVectorInverse(parent,...(state.pivot??state).offset),[u,v]=axisVectorInverse(world,...state.offset);
  const [a,b]=point,d=a*a+b*b,along=(a*u+b*v)/d,across=(a*v-b*u)/d;
  const mix=c.mix??1,stretch=Math.max(-1,Math.min(1,along));
  const turn=degrees(Math.atan2(across,Math.max(.1,1+along)));
  local.x+=x*c.xMix*mix;local.y+=y*c.yMix*mix;local.angle+=turn*c.angleMix*mix;
  local.scaleX*=Math.exp(stretch*c.scaleXMix*mix);
  local.scaleY*=Math.exp(-stretch*c.scaleYMix*mix);
  if(c.shearMix&&mix)local.shear=degrees(Math.atan(Math.tan(rad(local.shear))+across*c.shearMix*mix));
}
