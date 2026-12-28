import {at,invert,rad} from './geometry.mjs';
import {bearing,boneChannels,setWorldPose,shortest} from './skeleton-transform.mjs';

export const followChannels={x:'followX',y:'followY',angle:'followAngle',scaleX:'followScaleX',scaleY:'followScaleY',shear:'followShear'};
const validAxes=v=>v&&typeof v==='object'&&!Array.isArray(v)&&
  Object.entries(v).every(([k,n])=>Object.hasOwn(followChannels,k)&&Number.isFinite(n));

export function checkFollow(c,byId){
  if(!byId.has(c.from)||!Array.isArray(c.bones)||!c.bones.length||c.bones.some(id=>!byId.has(id)||id===c.from)||
     new Set(c.bones).size!==c.bones.length)throw Error('分轴跟随需要控制骨和不重复的受控骨');
  if(!validAxes(c.mixes)||!Object.keys(c.mixes).length||!validAxes(c.offset??{})||
     c.bone!=null||c.channels||c.mappings||c.inputSpace)throw Error('请为分轴跟随单独设置轴权重和偏移');
  if(!['local','world'].includes(c.space)||typeof (c.relative??false)!=='boolean')throw Error('分轴跟随的空间或相对开关无效');
  if(c.scaleMode!==undefined&&(c.scaleMode!=='ratio'||c.space!=='local'||c.relative))
    throw Error('轴长比仅适用于局部绝对跟随');
  if(c.origin!==undefined&&(!Array.isArray(c.origin)||c.origin.length!==2||!c.origin.every(Number.isFinite)))
    throw Error('相对跟随的原点坐标无效');
  if(c.space==='world')for(let b=byId.get(c.from);b;b=byId.get(b.parent))
    if(c.bones.includes(b.id))throw Error('世界跟随的控制骨不可在受控骨下');
}

// Use the actual distance along each axis. QR's signed Y component alone
// shrinks as shear increases and would unintentionally shorten a linked part.
function worldAxes(m){
  const angle=bearing(m),other=bearing([m[2],m[3]]);
  return {x:m[4],y:m[5],angle,scaleX:Math.hypot(m[0],m[1]),scaleY:Math.hypot(m[2],m[3]),shear:shortest(angle+90-other)};
}
function localAxes(p){
  return {...p,scaleY:p.scaleY/Math.cos(rad(p.shear))};
}
function matrix({x,y,angle,scaleX,scaleY,shear}){
  const a=rad(angle),b=rad(angle+90-shear);
  return [scaleX*Math.cos(a),scaleX*Math.sin(a),scaleY*Math.cos(b),scaleY*Math.sin(b),x,y];
}

function matchOffset(current,input,source,relative,origin,sign){
  const angle=(relative?0:current.angle)-input.angle;
  const [x,y]=source?at(invert(source),relative?origin:[current.x,current.y]):
    [(relative?0:current.x)-input.x,(relative?0:current.y)-input.y];
  return {x,y,angle:source?sign*shortest(angle):angle,
    shear:sign*shortest((relative?0:current.shear)-input.shear),
    scaleX:(relative?1:current.scaleX)-input.scaleX,scaleY:(relative?1:current.scaleY)-input.scaleY};
}

function goalOf(input,source,sign,{relative,offset={},origin=[0,0]}){
  let {x=0,y=0,angle=0,scaleX=0,scaleY=0,shear=0}=offset;
  if(source){
    [x,y]=at(source,[x,y]);
    if(relative){x-=origin[0];y-=origin[1];}
  }else{x+=input.x;y+=input.y;}
  return {x,y,angle:input.angle+sign*angle,scaleX:input.scaleX+scaleX,scaleY:input.scaleY+scaleY,shear:input.shear+sign*shear};
}

function blendAxes(before,goal,weights,{relative,space,scaleMode}){
  const out={...before};
  for(const k of boneChannels){
    if(!weights[k])continue;
    const scale=k==='scaleX'||k==='scaleY';
    const target=relative?(scale?before[k]*goal[k]:before[k]+goal[k]):goal[k];
    const d=target-before[k];
    const circular=space==='world'&&(k==='angle'||k==='shear');
    out[k]+=weights[k]*(circular?shortest(d):d);
    if(scale&&scaleMode==='ratio')out[k]/=before[k];
    if(scale&&out[k]*before[k]<=0)throw Error('跟随的缩放越过零点，请改用翻面投影');
  }
  return out;
}

// Take one snapshot for the entire group. Resolve each world output against
// its new parent in hierarchy order, even if parent and child are both listed.
export function followGroup(c,local,world,signs){
  const source=c.space==='world'?world.get(c.from):null;
  const sign=source&&source[0]*source[3]<source[1]*source[2]?-1:1;
  const input=source?worldAxes(source):localAxes(local.get(c.from));
  const goal=goalOf(input,source,sign,c),weights={},targets=new Set(c.bones);
  for(const k of boneChannels)weights[k]=(c[followChannels[k]]??c.mixes[k]??0)*(c.mix??1);
  const report={input,goal,weights};
  const enabled=Object.values(weights).some(Boolean);
  function apply(b,p,parent){
    if(!targets.has(b.id))return;
    const before=source?worldAxes(world.get(b.id)):localAxes(p);
    const out=blendAxes(before,goal,weights,c);
    if(b.id===c.bones[0]){
      report.before=before;report.output=out;
      report.match=matchOffset(before,input,source,c.relative,c.origin??[0,0],sign);
      if(c.scaleMode==='ratio')for(const k of ['scaleX','scaleY']){
        const w=weights[k]||c.mixes[k]||1;
        report.match[k]+=before[k]*(before[k]-1)/w;
      }
    }
    if(!enabled)return;
    if(source)setWorldPose(b,p,parent,signs,matrix(out));
    else{
      if(Math.abs(out.shear)>=90)throw Error('跟随的剪切超过可逆范围');
      Object.assign(p,out,{scaleY:out.scaleY*Math.cos(rad(out.shear))});
    }
  }
  return {apply,report};
}
