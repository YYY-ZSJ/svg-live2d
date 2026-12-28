import {externalId,readScalars,spineKeys,forwardSteps} from './interop-spine-tracks.mjs';
import {mappedFrames} from './interop-spine-components.mjs';
import {fields,forceScale,coefficients} from './interop-spine-physics.mjs';
import {limitConstraint} from './animated-constraints.mjs';

const reset='reset';
const routes={...fields,reset};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function readRow(key,frames,{rule,physics},global){
  if(!Object.hasOwn(routes,key))throw Error('未知物理轨');
  const channel=routes[key],gain=forceScale(key,physics.scale);
  const row={kind:'constraint',target:rule.id,channel,id:externalId('SpineKey',rule.id,channel),timePrecision:'float32'};
  if(global)row.spineGlobal=true;
  if(key===reset){
    if(!Array.isArray(frames))throw Error('复位轨无效');
    row.keys=readScalars(frames.map(({time})=>({time})),'value',0).map(([t],i)=>[t,i+1,'step']);
  }else{
    row.keys=readScalars(frames,'value',0,gain);
    if(row.keys.some(([,v])=>limitConstraint(channel,v)!==v))throw Error('键值超出可编辑范围');
    if(frames.some(f=>Array.isArray(f.curve)))row.spineCurve=frames.map(({time=0,value=0,curve})=>({time,value,curve}));
  }
  if(row.keys.some(([t],i)=>i&&Math.fround(t)<=Math.fround(row.keys[i-1][0])))throw Error('单精度时间重叠');
  return row;
}

export function readPhysicsTracks(label,source,all,losses){
  const rules=all.filter(r=>r.section==='physics'),out=[];
  for(const [name,tracks] of Object.entries(source)){
    const refs=rules.filter(r=>!name||r.name===name);
    if(!refs.length){losses.push(label+'/physics/'+name+' 约束未导入');continue;}
    for(const [key,frames] of Object.entries(tracks??{})){
      const location=[label,'physics',name||'全局',key].join('/');
      const targets=refs.filter(ref=>name||key===reset||ref.physics.globals.includes(key));
      if(!targets.length)losses.push(location+' 未匹配任何全局开关');
      for(const ref of targets){
        try{
          const row=readRow(key,frames,ref,!name),index=out.findIndex(r=>r.id===row.id);
          if(index===-1)out.push(row);
          else if(key===reset){
            const times=new Map([...out[index].keys,...row.keys].map(([t])=>[Math.fround(t),t]));
            out[index]={...row,spineGlobal:true,keys:[...times.values()].sort((a,b)=>a-b).map((t,i)=>[t,i+1,'step'])};
          }else{
            losses.push(location+' 与同名物理轨重叠，按具名轨导入');
            if(name)out[index]=row;
          }
        }catch(e){losses.push(location+' '+e.message);}
      }
    }
  }
  return out;
}

function resetFrames(row,rule){
  let previous=rule.reset??0;
  const frames=[];
  for(const [time,value] of forwardSteps(row.keys)){
    if(value!==previous)frames.push({time});
    previous=value;
  }
  return frames;
}

function coefficientFrames(out,rule,rows,losses){
  const tracks=rows.filter(r=>['frequency','damping','mass'].includes(r.channel));
  if(!tracks.length)return;
  const frames=mappedFrames(tracks,rule,coefficients,{stiffness:.01,retention:.0001});
  for(const key of ['strength','damping']){
    if(key==='strength'&&!tracks.some(r=>r.channel==='frequency'))continue;
    out[key]=frames.map(f=>({time:f.time,value:f[fields[key]],curve:f.curve}));
  }
  losses.push(rule.id+' 的频率、阻尼或质量联动已分段近似换算，请核对键间运动');
}

export function writePhysicsKeys(rows,ref,losses){
  const {rule,physics}=ref,tracks={};
  const combined=new Set();
  if(!rule.space||rule.space==='world'){
    for(const [field,extra] of [['wind','forceX'],['gravity','forceY']]){
      if(!rows.some(r=>r.channel===extra))continue;
      combined.add(field);combined.add(extra);
      const pair=rows.filter(r=>r.channel===field||r.channel===extra);
      tracks[field]=mappedFrames(pair,rule,c=>({value:((c[field]??0)+(c[extra]??0))/physics.scale}));
      losses.push(rule.id+'/'+extra+' 的世界附加力已合入 '+field);
    }
  }
  for(const row of rows){
    if(combined.has(row.channel))continue;
    if(rule.solver!=='steps'&&['frequency','damping'].includes(row.channel))continue;
    const key=Object.keys(routes).find(k=>routes[k]===row.channel);
    if(!key){losses.push(rule.id+'/'+row.channel+' 无对应物理轨，请先烘焙');continue;}
    if(key===reset){
      const frames=resetFrames(row,rule);
      if(frames.length)tracks.reset=frames;
      continue;
    }
    const gain=forceScale(key,physics.scale);
    const extra=key==='wind'?rule.forceX:key==='gravity'?rule.forceY:0;
    const add=(!rule.space||rule.space==='world')&&extra||0;
    const kept=row.spineCurve;
    if(!add&&kept&&same(readScalars(kept,'value',0,gain),row.keys))tracks[key]=kept;
    else tracks[key]=spineKeys(row.keys,1/gain,-add,'linear');
  }
  if(rule.solver!=='steps')coefficientFrames(tracks,rule,rows,losses);
  return Object.keys(tracks).length?tracks:null;
}

function commonResets(out,targets){
  const frames=targets.map(r=>out[r.name]?.reset??[]);
  const rest=frames.slice(1).map(keys=>new Set(keys.map(f=>Math.fround(f.time))));
  const shared=frames[0].filter(f=>rest.every(set=>set.has(Math.fround(f.time))));
  if(!shared.length)return false;
  (out['']??={}).reset=shared;
  const times=new Set(shared.map(f=>Math.fround(f.time)));
  targets.forEach(({name},i)=>{
    const own=frames[i].filter(f=>!times.has(Math.fround(f.time)));
    if(own.length)out[name].reset=own;
    else delete out[name].reset;
    if(!Object.keys(out[name]).length)delete out[name];
  });
  return true;
}

// Editing any member turns that shared channel into separate named timelines.
export function combineGlobals(out,rules,grouped,losses){
  const refs=[...rules.values()].filter(r=>r.section==='physics');
  for(const [key,ch] of Object.entries(routes)){
    const targets=refs.filter(r=>key===reset||r.physics.globals.includes(key));
    const shared=r=>grouped.get(r.rule.id)?.some(row=>row.channel===ch&&row.spineGlobal);
    if(!targets.some(shared))continue;
    if(key===reset&&targets.every(shared)&&commonResets(out,targets))continue;
    const frames=out[targets[0].name]?.[key];
    if(!frames||!targets.every(r=>shared(r)&&same(out[r.name]?.[key],frames))){
      losses.push(key+' 全局轨已按当前约束拆分为具名轨');continue;
    }
    (out['']??={})[key]=frames;
    for(const r of targets){
      delete out[r.name][key];
      if(!Object.keys(out[r.name]).length)delete out[r.name];
    }
  }
}
