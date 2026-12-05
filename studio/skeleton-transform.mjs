import {at,invert,mul,rad,unit} from './geometry.mjs';

export const inheritanceModes=['normal','translation','orthogonal','rotation','stretch'];
export const affineDefaults={scaleX:1,scaleY:1,shear:0};
export const boneChannels=['x','y','angle',...Object.keys(affineDefaults)];
export const degrees=r=>r*180/Math.PI;
export const bearing=([x,y])=>degrees(Math.atan2(y,x));
export const shortest=a=>((a+180)%360+360)%360-180;
const determinant=m=>m[0]*m[3]-m[1]*m[2];
const inheritsSigns=mode=>!mode||mode==='normal'||mode==='orthogonal';

// The sign chosen by the author distinguishes a horizontal mirror from a 180° turn.
// Scale channels cannot cross zero over the declared parameter domain.
export function axisSigns(ordered) {
  const signs=new Map();
  for(const b of ordered)signs.set(b.id,Math.sign(b.scaleX??1)*(inheritsSigns(b.inherit)?signs.get(b.parent)??1:1));
  return signs;
}

// P = R F K: proper rotation, signed diagonal reflection and upper triangular stretch.
// Every mode inherits the full parent transform for the joint position.
export function inheritedAxes(parent,mode='normal',parentSign=1) {
  if(mode==='normal')return parent;
  if(mode==='translation')return unit;
  const [a,b,c,d]=parent,len=Math.hypot(a,b),det=determinant(parent);
  if(mode==='stretch')return [len,0,(a*c+b*d)/len,Math.abs(det)/len,0,0];
  const x=a/len,y=b/len;
  if(mode==='orthogonal'){const sign=Math.sign(det);return [x,y,-sign*y,sign*x,0,0];}
  if(mode==='rotation')return [parentSign*x,parentSign*y,-parentSign*y,parentSign*x,0,0];
  throw Error('未知的骨骼继承方式 '+mode);
}

export function boneWorld(parent,axes,pose) {
  const sx=pose.scaleX??1,sy=pose.scaleY??1,k=Math.tan(rad(pose.shear??0));
  const c=Math.cos(rad(pose.angle)),s=Math.sin(rad(pose.angle));
  const m=mul(axes,[c*sx,s*sx,(k*c-s)*sy,(k*s+c)*sy,0,0]);
  [m[4],m[5]]=at(parent,[pose.x,pose.y]);
  const det=Math.abs(determinant(m)),norm=Math.max(...m.slice(0,4).map(Math.abs));
  if(!m.every(Number.isFinite)||det<1e-9||det<=32*Number.EPSILON*norm*norm)throw Error('骨骼世界坐标系奇异或病态');
  return m;
}

export function axisVectorInverse(m,x,y) {
  const det=determinant(m);
  return [(m[3]*x-m[2]*y)/det,(m[0]*y-m[1]*x)/det];
}

export function aimWorld(p,axes,angle,mix) {
  if(!mix)return;
  const localAngle=rad(p.angle),sign=Math.sign(p.scaleX??1);
  const c=Math.cos(localAngle)*sign,s=Math.sin(localAngle)*sign;
  const current=bearing([axes[0]*c+axes[2]*s,axes[1]*c+axes[3]*s]);
  const wanted=rad(current+shortest(angle-current)*mix);
  const v=axisVectorInverse(axes,Math.cos(wanted)*sign,Math.sin(wanted)*sign);
  p.angle+=shortest(bearing(v)-p.angle);
}

// Decompose the requested world frame using the signed X axis of the original binding.
export function relativeBone(bone,parent,newParent,world,oldSign,newParentSign) {
  const axes=inheritedAxes(newParent,bone.inherit,newParentSign),m=mul(invert(axes),world);
  const sign=oldSign*(inheritsSigns(bone.inherit)?newParentSign:1),sx=Math.hypot(m[0],m[1])*sign;
  const sy=determinant(m)/sx,k=(m[0]*m[2]+m[1]*m[3])/(sx*sy);
  const [x,y]=at(invert(newParent),world.slice(4)),angle=bone.angle+shortest(bearing([m[0]*sign,m[1]*sign])-bone.angle);
  const out={...bone,parent,x,y,angle},next={scaleX:sx,scaleY:sy,shear:degrees(Math.atan(k))};
  for(const [key,value] of Object.entries(next)){
    if(key in bone||Math.abs(value-affineDefaults[key])>1e-12)out[key]=value;
  }
  return out;
}

// Parameter gains on the same control must be combined before bounding an expression.
function channel(b,name,params) {
  let base=b[name]??affineDefaults[name];const gains=new Map();
  for(const d of b.drivers?.[name]??[]){
    base-=d.gain*(d.rest??params[d.parameter].default??0);
    gains.set(d.parameter,(gains.get(d.parameter)??0)+d.gain);
  }
  return {base,gains};
}
function bounds({base,gains},params){
  let lo=base,hi=base;
  for(const [id,gain] of gains){const p=params[id],a=gain*p.min,b=gain*p.max;lo+=Math.min(a,b);hi+=Math.max(a,b);}
  return [lo,hi];
}
export function checkAffineChannels(b,params,parentMinArea=1) {
  if(!inheritanceModes.includes(b.inherit??'normal'))throw Error('未知的骨骼继承方式 '+b.id);
  let area=['normal','stretch'].includes(b.inherit??'normal')?parentMinArea:1;
  for(const name of Object.keys(affineDefaults)){
    if(b[name]===undefined&&!b.drivers?.[name]?.length)continue;
    const rest=b[name]===undefined?affineDefaults[name]:b[name],[lo,hi]=bounds(channel(b,name,params),params);
    if(![rest,lo,hi].every(Number.isFinite))throw Error('骨骼仿射通道无效 '+b.id+' / '+name);
    if(name==='shear'?(Math.min(rest,lo)<=-90||Math.max(rest,hi)>=90):
        (Math.min(rest,lo)<=0&&Math.max(rest,hi)>=0))throw Error('静止值或参数范围会造成骨骼奇异 '+b.id+' / '+name);
    if(name!=='shear')area*=Math.min(Math.abs(rest),Math.abs(lo),Math.abs(hi));
  }
  if(!Number.isFinite(area)||area<1e-9)throw Error('骨骼在参数范围内的世界面积过小或未定 '+b.id);
  return area;
}

export function checkTwoBoneAffine(first,second,params) {
  const error=()=>{throw Error('双骨 IK 需要首骨本地等比、无剪切，次骨完整继承；可改为单骨 IK 或调整骨链 '+first.id);};
  if((second.inherit??'normal')!=='normal')error();
  const x=channel(first,'scaleX',params),y=channel(first,'scaleY',params),h=channel(first,'shear',params);
  const sign=Math.sign((first.scaleX??1)*(first.scaleY??1));
  if(Math.abs(x.base-sign*y.base)>1e-10||Math.abs(h.base)>1e-10||
    [...new Set([...x.gains.keys(),...y.gains.keys()])].some(id=>Math.abs((x.gains.get(id)??0)-sign*(y.gains.get(id)??0))>1e-12)||
    [...h.gains.values()].some(v=>Math.abs(v)>1e-12))error();
}
