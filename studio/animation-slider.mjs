import {propertySampler,keyedBoneLocal} from './property-sampler.mjs';
import {driverValue} from './skeleton.mjs';
import {affineDefaults,boneChannels} from './skeleton-transform.mjs';
import {pendulumOutputIds} from './pendulum-planar.mjs';

function controls({rig,animation}){
  return (rig.sliders??[]).map(s=>({
    s,bone:rig.bones?.find(b=>b.id===s.bone),clip:animation.clips?.find(c=>c.id===s.clip)
  }));
}

export function checkSliders(model){
  const rows=controls(model);
  const feedsControl=t=>t.kind==='bone'&&rows.some(({s})=>s.bone===t.target&&
    (s.channel===t.channel||t.channel==='scale'&&s.channel.startsWith('scale')));
  for(const {s,bone,clip} of rows){
    if(!clip)throw Error('滑块引用的片段不存在 '+s.id);
    if(!Array.isArray(s.range)||s.range.length!==2||!s.range.every(Number.isFinite)||s.range[0]===s.range[1])
      throw Error('请为滑块提供两个不同的输入端点 '+s.id);
    if([s.parameter,s.bone,s.value].filter(v=>v!=null).length!==1||
      s.parameter!=null&&!Object.hasOwn(model.rig.parameters,s.parameter)||
      s.bone!=null&&(!bone||!boneChannels.includes(s.channel))||
      s.value!=null&&!Number.isFinite(s.value))throw Error('滑块只接受一个手动值、参数或控制骨通道 '+s.id);
    if(s.mix!=null&&(!Number.isFinite(s.mix)||s.mix<0||s.mix>1))throw Error('滑块混合需要 0 到 1 之间的数值 '+s.id);
    if(s.mode!=null&&!['override','add'].includes(s.mode)||s.loop!=null&&typeof s.loop!=='boolean')
      throw Error('滑块混合或循环方式无效 '+s.id);
    if(s.window!=null&&(!Array.isArray(s.window)||s.window.length!==2||
      !s.window.every(t=>Number.isFinite(t)&&t>=0&&t<=clip.duration)))throw Error('滑块采样区间超出片段 '+s.id);
    if(clip.propertyTracks?.some(feedsControl))throw Error('滑块循环写回控制骨通道 '+s.id);
  }
  if(rows.length)parameterOrder(model.rig,rows);
}

// Parameter outputs feed the pendulum solver. Pure property sliders can also read
// its results, but a parameter-producing slider must have all of its inputs earlier.
function parameterOrder(rig,rows){
  const writers=new Map(),sources=new Map((rig.parameterDrivers??[]).map(d=>[d.target,d.source]));
  const pendulums=new Set(pendulumOutputIds(rig.pendulums));
  const targets=rows.filter(r=>Object.keys(r.clip.tracks).length);
  for(const row of targets)for(const key of Object.keys(row.clip.tracks)){
    if(pendulums.has(key))throw Error('滑块不可覆盖摆链输出 '+key);
    if(!writers.has(key))writers.set(key,[]);
    writers.get(key).push(row);
  }
  const result=[],path=new Set(),done=new Set();
  function visit(row){
    if(done.has(row))return;
    if(path.has(row))throw Error('滑块参数循环 '+[...path,row].map(r=>r.s.id).join(' → '));
    path.add(row);
    const {s,bone}=row;
    const inputs=s.parameter?[s.parameter]:(bone?.drivers?.[s.channel]??[]).map(d=>d.parameter);
    for(const key of inputs){
      const seen=new Set();
      for(let id=key;id!=null;id=sources.get(id)){
        if(seen.has(id))throw Error('参数驱动形成循环 '+id);
        seen.add(id);
        if(pendulums.has(id))throw Error('写入参数的滑块不能读取摆链输出 '+s.id+' · '+id);
        for(const writer of writers.get(id)??[])visit(writer);
      }
    }
    path.delete(row);done.add(row);result.push(row);
  }
  targets.forEach(visit);
  return result;
}

// A recorder needs upstream control times before downstream local keys.
export function sliderOrder(model){
  const rows=controls(model);
  if(!rows.length)return rows;
  return [...parameterOrder(model.rig,rows),...rows.filter(r=>!Object.keys(r.clip.tracks).length)];
}

function sample({s,bone,clip},pose,base,params){
  const [start,end]=s.range,c=s.channel;
  let value=s.value??pose[s.parameter];
  if(bone){
    const initial=(bone[c]??affineDefaults[c])+driverValue(bone.drivers?.[c],pose,params);
    value=keyedBoneLocal(c,initial,base.bones[bone.id],bone);
  }
  const u=(value-start)/(end-start),a=s.window?.[0]??0,b=s.window?.[1]??clip.duration;
  const fraction=s.loop&&(u<0||u>1)?u-Math.floor(u):Math.min(1,Math.max(0,u));
  return {clip:s.clip,value,fraction,local:a+fraction*(b-a),weight:s.mix??1};
}

function baseSampler(model,rows){
  const at=rows.some(r=>r.bone)?propertySampler(model):null;
  return context=>at?.(context.animation?context.time:undefined,context.live);
}

export function bindParameterSliders(model,apply){
  if(!model.rig.sliders?.length)return;
  const rows=parameterOrder(model.rig,controls(model));
  if(!rows.length)return;
  const properties=baseSampler(model,rows);
  return (pose,context,locked)=>{
    const base=properties(context);
    let out={...pose};
    for(const row of rows){
      if(row.s.clip===context.clipPreview)continue;
      const layer=sample(row,out,base,model.rig.parameters);
      if(layer.weight)out=apply(out,row.clip,{...layer,mode:row.s.mode??'override'},locked);
    }
    return out;
  };
}

// Read control bones before constraints and before applying any slider. No playback cursor or events.
export function bindSliders(model){
  if(!model.rig.sliders?.length)return (_,context)=>context;
  const rows=controls(model),properties=baseSampler(model,rows);
  return (pose,context)=>{
    const base=properties(context),live=[...context.live??[]],sliders=Object.create(null);
    for(const row of rows){
      if(row.s.clip===context.clipPreview)continue;
      const layer=sample(row,pose,base,model.rig.parameters);
      sliders[row.s.id]=layer;
      live.push({clip:layer.clip,local:layer.local,mode:row.s.mode??'override',weight:layer.weight});
    }
    return {...context,live,sliders};
  };
}
