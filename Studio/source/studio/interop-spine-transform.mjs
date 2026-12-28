import {checkFollow,followChannels} from './skeleton-follow.mjs';
import {externalId,readScalars} from './interop-spine-tracks.mjs';
import {mixFrames} from './interop-spine-components.mjs';

// Curve controls are interleaved in file order. An omitted Y copies X on that frame.
const fields={angle:'mixRotate',x:'mixX',y:'mixY',scaleX:'mixScaleX',scaleY:'mixScaleY',shear:'mixShearY'};
const axes=Object.keys(fields);
function normalize(frame){
  const {mixX=1,mixY=mixX,mixScaleX=1,mixScaleY=mixScaleX}=frame;
  return {...frame,mixX,mixY,mixScaleX,mixScaleY};
}
function adjustments(c,bones,{origin,axes={}}){
  if(c.space==='world')return {x:0,y:0,shear:0};
  const relative=c.relative,source=bones.get(c.from);
  const correction=id=>{
    const b=bones.get(id),shift=Number(!relative&&!b.parent)-Number(!source.parent);
    const shear=(axes[c.from]?.shearX??0)-(relative?0:axes[id]?.shearX??0);
    if(axes[c.from]?.phase||axes[id]?.phase)throw Error('局部跟随包含偏轴镜像，请先烘焙');
    return {x:shift*origin[0],y:shift*origin[1],shear};
  };
  const first=correction(c.bones[0]);
  for(const id of c.bones.slice(1)){
    const adjustment=correction(id);
    if(Object.keys(first).some(k=>first[k]!==adjustment[k]))throw Error('组内原点或剪切基准不同，需分别建立约束');
  }
  return first;
}

export function readTransform(source,bones,context){
  const {name,target,local=false,relative=false,x=0,y=0,rotation=0,scaleX=0,scaleY=0,shearY=0}=source;
  if(typeof local!=='boolean'||![x,y,rotation,scaleX,scaleY,shearY].every(Number.isFinite))throw Error('变换空间或偏移无效');
  const frame=normalize(source),mixes=Object.fromEntries(axes.map(k=>[k,frame[fields[k]]??1]));
  const c={type:'copy',id:externalId('SpineFollow',name),from:target,bones:source.bones?.slice(),mixes,
    space:local?'local':'world',relative};
  if(local&&!relative)c.scaleMode='ratio';
  if(!local&&relative)c.origin=[...context.origin];
  checkFollow(c,bones);
  if(c.scaleMode&&c.bones.some(id=>['scaleX','scaleY'].some(k=>bones.get(id)[k]<0)))throw Error('轴长比受控骨有负缩放，请先烘焙');
  const a=adjustments(c,bones,context);
  c.offset={x:x+a.x,y:-y+a.y,angle:-rotation+a.shear,scaleX,scaleY,shear:shearY+a.shear};
  return c;
}

function mixFrame(c){
  return Object.fromEntries(axes.map(k=>[fields[k],(c[followChannels[k]]??c.mixes[k]??0)*(c.mix??1)]));
}
export function writeTransform(c,bones,context,losses){
  if(c.space==='local'&&!c.relative&&c.scaleMode!=='ratio'&&(c.mixes.scaleX||c.mixes.scaleY))
    losses.push(c.id+' 的局部绝对缩放导回为轴长比，非单位轴请先烘焙');
  const a=adjustments(c,bones,context);
  if(c.space==='world'&&c.relative&&context.origin.some((v,i)=>v!==(c.origin?.[i]??0)))
    throw Error('相对跟随原点与导出原点不同，请先烘焙');
  const {x=0,y=0,angle=0,scaleX=0,scaleY=0,shear=0}=c.offset??{};
  return {bones:[...c.bones],target:c.from,local:c.space==='local',relative:!!c.relative,
    x:x-a.x,y:a.y-y,rotation:a.shear-angle,scaleX,scaleY,shearY:shear-a.shear,...mixFrame(c)};
}

export function readTransformKeys(frames,c,losses,{transformShear}={}){
  const source=frames.map(normalize),rows=[];
  for(const [index,k] of axes.entries()){
    const keys=readScalars(source,fields[k],index*4,1,1);
    if(k==='shear'&&keys.some(([,v])=>v!==keys[0][1])){
      if(transformShear==='first'){
        keys.splice(1);
        losses.push(c.id+' 按 4.2.22 保持首键，后续剪切权重未写入工程');
      }else losses.push(c.id+' 保留剪切动画，4.2.22 会保持首键，4.2.121 逐键播放');
    }
    if(index&&keys.every(([,v])=>v===c.mixes[k]))continue;
    const channel=followChannels[k];
    rows.push({id:externalId('SpineKey',c.id,channel),kind:'constraint',target:c.id,channel,timePrecision:'float32',keys});
  }
  return rows;
}

export function writeTransformKeys(rows,c,losses){
  if(rows.some(r=>r.channel==='followShear'&&r.keys.some(([,v])=>v!==r.keys[0][1])))
    losses.push(c.id+' 的剪切权重动画应使用 4.2.121 读取，4.2.22 只应用首键');
  if(c.space==='local'&&!c.relative&&c.scaleMode!=='ratio'&&rows.some(r=>['followScaleX','followScaleY'].includes(r.channel)))
    losses.push(c.id+' 的局部缩放动画使用轴长比，请核对非单位轴');
  return mixFrames(rows,c,mixFrame,losses);
}
