import {channelsFor,constraintRest,heldConstraint} from './animated-constraints.mjs';
import {externalId,forwardSteps,readScalars} from './interop-spine-tracks.mjs';
import {componentFrames} from './interop-spine-components.mjs';
import {discreteValue,sampleTrack} from './value-curve.mjs';

const bend=v=>v===false?1:-1;
const continuous=['mix','softness'];
const fields=['mix','softness','bend','stretch','compress'];
export function readIK(source,bones){
  const {name,bones:ids,target,mix=1,softness=0,stretch=false,compress=false,uniform=false}=source;
  if(!Array.isArray(ids)||![1,2].includes(ids.length)||ids.some(id=>!bones.has(id))||!bones.has(target))
    throw Error('需要一根或两根骨和已映射目标骨');
  if(![mix,softness].every(Number.isFinite)||mix<0||mix>1||softness<0)throw Error('权重或软伸直距离无效');
  if(![stretch,compress,uniform,source.bendPositive??true].every(v=>typeof v==='boolean'))throw Error('IK 开关值无效');
  const c={type:'ik',id:externalId('SpineIK',name),bones:[...ids],targetBone:target,mix,stretch,uniform};
  if(ids.length===2){
    const b=bones.get(ids[1]);
    if(b.parent!==ids[0]||Math.hypot(b.x,b.y)<1e-9||b.inherit&&b.inherit!=='normal')
      throw Error('双骨需父子相连且次骨完整继承');
    if(compress)throw Error('双骨压缩没有对应控制');
    c.solver='axis';c.bend=bend(source.bendPositive);c.softness=softness;
  }else c.compress=compress;
  for(let b=bones.get(target);b;b=bones.get(b.parent))if(ids.includes(b.id))throw Error('目标在受控骨链内');
  return c;
}

function ikFrame(c){
  const out={mix:c.mix??1,stretch:!!c.stretch};
  if(c.bones.length===2){out.bendPositive=(c.bend??1)<0;out.softness=c.softness??0;}
  else out.compress=!!c.compress;
  return out;
}

export function writeIK(c){
  if(!c.targetBone||c.target?.some(v=>v!==0)||Object.values(c.drivers??{}).some(ds=>ds.length))
    throw Error('目标需绑定到无动态偏移的目标骨原点');
  if(c.preserveVolume)throw Error('保面积拉伸需先烘焙');
  return {bones:[...c.bones],target:c.targetBone,uniform:!!c.uniform,...ikFrame(c)};
}

export function readIKKeys(frames,c){
  const rows=[],valid=channelsFor(c);
  for(const channel of fields){
    if(!valid.includes(channel))continue;
    const field=channel==='bend'?'bendPositive':channel,discrete=heldConstraint(channel);
    const offset=continuous.indexOf(channel)*4;
    const keys=discrete?frames.map(f=>{
      const flag=f[field]??(channel==='bend');
      if(typeof flag!=='boolean')throw Error('动画开关值无效 '+field);
      return [f.time??0,channel==='bend'?bend(flag):Number(flag),'step'];
    }):readScalars(frames,field,offset,1,channel==='mix'?1:0);
    if(keys.some(([,v])=>v<0&&!discrete||channel==='mix'&&v>1))throw Error('动画值超界 '+field);
    if(channel!=='mix'&&keys.every(([,v])=>v===constraintRest(c,channel)))continue;
    rows.push({kind:'constraint',id:externalId('SpineKey',c.id,channel),target:c.id,channel,timePrecision:'float32',keys});
  }
  return rows;
}

export function writeIKKeys(rows,c,losses){
  const tracks=[];
  if(c.bones.length===2&&c.solver!=='axis'&&rows.some(r=>['softness','stretch'].includes(r.channel)))
    losses.push(c.id+' 的动画距离控制在目标阅读器使用轴线规则');
  for(const r of rows){
    if(!fields.includes(r.channel)){losses.push(c.id+'/'+r.channel+' 的 IK 控制需烘焙');continue;}
    tracks.push({...r,discrete:heldConstraint(r.channel),keys:forwardSteps(r.keys)});
  }
  if(!tracks.length)return;
  return componentFrames(tracks,time=>{
    const current={...c};
    for(const {channel,keys,discrete} of tracks){
      if(time>=keys[0][0])current[channel]=discrete?discreteValue(keys,time):sampleTrack(keys,time,'linear');
    }
    return {time,...ikFrame(current)};
  });
}
