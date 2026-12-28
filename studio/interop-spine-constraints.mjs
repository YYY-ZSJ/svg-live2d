import {readIK,readIKKeys,writeIK,writeIKKeys} from './interop-spine-ik.mjs';
import {readTransform,readTransformKeys,writeTransform,writeTransformKeys} from './interop-spine-transform.mjs';
import {readPath,writePath} from './interop-spine-path.mjs';
import {readPathKeys,writePathKeys} from './interop-spine-path-keys.mjs';

import {readSpinePhysics,writeSpinePhysics,physicsNotice} from './interop-spine-physics.mjs';
import {readPhysicsTracks,writePhysicsKeys,combineGlobals} from './interop-spine-physics-keys.mjs';

const adapters={
  physics:{read:readSpinePhysics,write:writeSpinePhysics},
  path:{read:readPath,keys:readPathKeys,write:writePath,tracks:writePathKeys},
  ik:{read:readIK,keys:readIKKeys,write:writeIK,tracks:writeIKKeys},
  transform:{read:readTransform,keys:readTransformKeys,write:writeTransform,tracks:writeTransformKeys}
};
export const ruleSections=Object.keys(adapters);

function assignRule(layers,section,entry,rule,losses){
  const owners=layers.filter(l=>l.skin[section]?.includes(entry.name));
  if(!entry.skin){
    if(owners.length)losses.push(entry.name+' 约束没有条件标记，按常驻处理');
    return;
  }
  if(!owners.length)throw Error('没有已选衣装启用约束');
  if(owners.some(l=>!l.outfit)){losses.push(entry.name+' 在基础皮肤中，约束按常驻处理');return;}
  // Owning a solver does not imply owning its driven bones.
  rule.requireActiveBones=true;
  for(const {outfit} of owners)(outfit.constraints??=[]).push(rule.id);
}

export function readRules(data,bones,context,losses){
  const rules=[];
  for(const section of ruleSections){
    const names=new Set();
    for(const source of data[section]??[]){
      const {name,order=0}=source;
      if(typeof name!=='string'||!name||names.has(name))throw Error(section+' 约束名称为空或重复');
      names.add(name);
      try{
        const result=adapters[section].read(source,bones,context,losses);
        const rule=result.rule??result;
        assignRule(context.layers,section,source,rule,losses);
        if(result.path)context.paths.set(source.target,result.path);
        rules.push({section,name,order,rule,physics:result.physics});
      }catch(e){losses.push(section+'/'+name+' '+e.message);}
    }
    for(const {skin} of context.layers)for(const name of skin[section]??[])
      if(!names.has(name))losses.push(skin.name+' 的专属约束不存在 '+section+'/'+name);
  }
  if(rules.some(r=>r.physics))losses.push(physicsNotice);
  return rules.sort((a,b)=>a.order-b.order);
}

export function readRuleTracks(label,animation,rules,properties,losses,options){
  for(const section of ruleSections){
    if(section==='physics'){
      properties.push(...readPhysicsTracks(label,animation.physics??{},rules,losses));
      continue;
    }
    for(const [name,frames] of Object.entries(animation[section]??{})){
      const ref=rules.find(r=>r.section===section&&r.name===name);
      const location=[label,section,name].join('/');
      if(!ref){losses.push(location+' 约束未导入');continue;}
      try{properties.push(...adapters[section].keys(frames,ref.rule,losses,options));}
      catch(e){losses.push(location+' '+e.message);}
    }
  }
}

function sectionOf(c){
  if(c.type==='ik'||c.type==='path'||c.type==='physics')return c.type;
  if(c.type==='copy'&&c.mixes)return 'transform';
}
export function writeRules(rig,meta,losses,context){
  const bones=new Map(rig.bones.map(b=>[b.id,b]));
  const records=new Map(),sections={};
  for(const rule of rig.constraints??[]){
    const original=meta?.rules?.find(r=>r.id===rule.id),name=original?.name??rule.id;
    try{
      const section=sectionOf(rule);
      if(!section)throw Error('原生 '+rule.type+' 约束未转换');
      const data=adapters[section].write(rule,bones,{...context,meta,original,axes:meta?.axes,slots:rig.slots??[]},losses);
      if(section==='ik'&&rule.bones.length===2&&rule.solver!=='axis'&&(rule.softness||rule.stretch))
        losses.push(rule.id+' 的软伸直或拉伸在目标阅读器使用轴线规则');
      if(sections[section]?.some(r=>r.name===name))throw Error('导出名称重复 '+name);
      const entry={name,order:records.size,...(data.entry??data)};
      (sections[section]??=[]).push(entry);
      records.set(rule.id,{name,section,rule,entry,path:data.path,physics:data.physics});
    }catch(e){losses.push('原生 constraints（'+rule.id+'）'+e.message);}
  }
  if(sections.physics)losses.push(physicsNotice);
  return {sections,records};
}

export function writeRuleTracks(label,tracks,rules,out,losses){
  const grouped=new Map();
  for(const r of tracks){
    if(!rules.has(r.target)){losses.push(label+'/'+r.target+' 约束轨没有可回写的约束');continue;}
    if(!grouped.has(r.target))grouped.set(r.target,[]);
    grouped.get(r.target).push(r);
  }
  for(const [id,rows] of grouped){
    const {rule,section,name}=rules.get(id);
    const frames=section==='physics'?writePhysicsKeys(rows,rules.get(id),losses):adapters[section].tracks(rows,rule,losses);
    if(frames)(out[section]??=Object.create(null))[name]=frames;
  }
  if(out.physics)combineGlobals(out.physics,rules,grouped,losses);
}
