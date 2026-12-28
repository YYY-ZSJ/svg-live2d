import {at,invert,mul,rad,unit} from './geometry.mjs';

export const inheritanceModes=['normal','translation','orthogonal','rotation','stretch','direction','directionUpright','worldStretch'];
export const affineDefaults={scaleX:1,scaleY:1,shear:0};
export const boneChannels=['x','y','angle',...Object.keys(affineDefaults)];
export const degrees=r=>r*180/Math.PI;
export const bearing=([x,y])=>degrees(Math.atan2(y,x));
export const shortest=a=>((a+180)%360+360)%360-180;
const determinant=m=>m[0]*m[3]-m[1]*m[2];
export const keepsLength=mode=>mode==='direction'||mode==='directionUpright';
const inheritsSigns=mode=>!mode||mode==='normal'||mode==='orthogonal'||keepsLength(mode);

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
  if(mode==='normal'||keepsLength(mode))return parent;
  if(mode==='translation')return unit;
  const [a,b,c,d]=parent,len=Math.hypot(a,b),det=determinant(parent);
  if(mode==='stretch')return [len,0,(a*c+b*d)/len,Math.abs(det)/len,0,0];
  const x=a/len,y=b/len;
  if(mode==='worldStretch'){
    const h=Math.abs(det)/len,xy=(len-h)*x*y;
    return [len*x*x+h*y*y,xy,xy,h*x*x+len*y*y,0,0];
  }
  if(mode==='orthogonal'){const sign=Math.sign(det);return [x,y,-sign*y,sign*x,0,0];}
  if(mode==='rotation')return [parentSign*x,parentSign*y,-parentSign*y,parentSign*x,0,0];
  throw Error('未知的骨骼继承方式 '+mode);
}

export function poseAxes(pose) {
  const sx=pose.scaleX??1,sy=pose.scaleY??1,k=Math.tan(rad(pose.shear??0));
  const c=Math.cos(rad(pose.angle)),s=Math.sin(rad(pose.angle));
  return [c*sx,s*sx,(k*c-s)*sy,(k*s+c)*sy,0,0];
}

// Fixed-length joints follow the transformed direction. Their axes depend on the current
// angle, unlike a rigid frame extracted from the parent's X axis alone.
const handedness=(axes,bone)=>bone.inherit==='direction'?Math.sign(determinant(axes)):1;
export function poseFrame(axes,bone,angle){
  if(!keepsLength(bone?.inherit))return axes;
  const t=rad(angle-(bone.directionOffset??0)),c=Math.cos(t),s=Math.sin(t);
  const a=axes[0]*c+axes[2]*s,b=axes[1]*c+axes[3]*s,h=handedness(axes,bone);
  const length=Math.hypot(a,b),x=(a*c+h*b*s)/length,y=(b*c-h*a*s)/length;
  return [x,y,-h*y,h*x,0,0];
}

export function boneWorld(parent,axes,pose,bone) {
  const m=mul(poseFrame(axes,bone,pose.angle),poseAxes(pose));
  [m[4],m[5]]=at(parent,[pose.x,pose.y]);
  const det=Math.abs(determinant(m)),norm=Math.max(...m.slice(0,4).map(Math.abs));
  if(!m.every(Number.isFinite)||det<1e-9||det<=32*Number.EPSILON*norm*norm)throw Error('骨骼世界坐标系奇异或病态');
  return m;
}

export function axisVectorInverse(m,x,y) {
  const det=determinant(m);
  return [(m[3]*x-m[2]*y)/det,(m[0]*y-m[1]*x)/det];
}

// Invert the direction and preserve the world magnitude used to edit length or fit a path.
export function localDirection(axes,bone,x,y){
  if(!keepsLength(bone?.inherit))return axisVectorInverse(axes,x,y);
  if(!x&&!y)return [0,0];
  const offset=rad(bone.directionOffset??0),h=handedness(axes,bone);
  const c=Math.cos(offset),s=Math.sin(offset);
  const [u,v]=axisVectorInverse(axes,x*c+h*y*s,y*c-h*x*s);
  const factor=Math.hypot(x,y)/Math.hypot(u,v);
  return [(u*c-v*s)*factor,(v*c+u*s)*factor];
}

export function aimWorld(p,axes,angle,mix,bone) {
  if(!mix)return;
  const localAngle=rad(p.angle),sign=Math.sign(p.scaleX??1);
  const c=Math.cos(localAngle)*sign,s=Math.sin(localAngle)*sign;
  const m=poseFrame(axes,bone,p.angle);
  const current=bearing([m[0]*c+m[2]*s,m[1]*c+m[3]*s]);
  const wanted=rad(current+shortest(angle-current)*mix);
  const v=localDirection(axes,bone,Math.cos(wanted)*sign,Math.sin(wanted)*sign);
  p.angle+=shortest(bearing(v)-p.angle);
}

// Decompose the requested world frame using the signed X axis of the original binding.
export function relativeBone(bone,parent,newParent,world,oldSign,newParentSign) {
  const axes=inheritedAxes(newParent,bone.inherit,newParentSign);
  const frame=keepsLength(bone.inherit)?poseFrame(axes,bone,bearing(localDirection(axes,bone,world[0],world[1]))):axes;
  const m=mul(invert(frame),world);
  const sign=oldSign*(inheritsSigns(bone.inherit)?newParentSign:1),sx=Math.hypot(m[0],m[1])*sign;
  const sy=determinant(m)/sx,k=(m[0]*m[2]+m[1]*m[3])/(sx*sy);
  const [x,y]=at(invert(newParent),world.slice(4)),angle=bone.angle+shortest(bearing([m[0]*sign,m[1]*sign])-bone.angle);
  const out={...bone,parent,x,y,angle},next={scaleX:sx,scaleY:sy,shear:degrees(Math.atan(k))};
  for(const [key,value] of Object.entries(next)){
    if(key in bone||Math.abs(value-affineDefaults[key])>1e-12)out[key]=value;
  }
  return out;
}

// Reconstruct local coordinates after an earlier rule changed the parent.
export function setWorldPose(b,p,parent,signs,world){
  const ref={...p,inherit:b.inherit,directionOffset:b.directionOffset};
  const result=relativeBone(ref,b.parent,parent,world,signs.get(b.id),signs.get(b.parent)??1);
  for(const k of boneChannels)p[k]=result[k];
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
  if(b.directionOffset!=null&&!Number.isFinite(b.directionOffset))throw Error('骨骼方向偏角无效 '+b.id);
  let area=['normal','stretch','worldStretch'].includes(b.inherit??'normal')?parentMinArea:1;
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

export function checkTwoBoneAffine(second) {
  if((second.inherit??'normal')!=='normal')throw Error('双骨 IK 需要次骨完整继承 '+second.id);
}
