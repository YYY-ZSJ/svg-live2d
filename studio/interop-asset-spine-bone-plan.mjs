import {constraintBones as writes,constraintInputs as reads,includeAncestors as addParents} from './bake-bone-scope.mjs';
import {visitParameterFields} from './parameter-rename.mjs';
import {pendulumOutputIds} from './pendulum-planar.mjs';
import {bakeIssue} from './interop-asset-bake-plan.mjs';

export const boneIssue=(message,hint='请用 ai 工程 find {"kind":"bones"} 核对 ID，bake.bones 支持 true 或骨 ID 数组')=>
  bakeIssue('bones',message,hint);
const local=r=>['bone','final','projection'].includes(r.kind);
const some=(items,ids)=>items.some(id=>ids.has(id));

function candidates({rig,animation:a}){
  const mixed=new Set(),direct=new Set(),rules=new Set(),late=new Set(),fields=new Map();
  const params=new Set([...pendulumOutputIds(rig.pendulums),...(rig.parameterDrivers??[]).map(d=>d.target)]);
  const placed=new Set((a.layers??[]).filter(l=>l.enabled&&l.weight).map(l=>l.clip));
  for(const s of rig.sliders??[])if(s.mix!==0)placed.add(s.clip);
  for(const clip of a.clips??[])if(placed.has(clip.id)){
    for(const p of Object.keys(clip.tracks))params.add(p);
    for(const row of clip.propertyTracks??[]){
      if(local(row))mixed.add(row.target);
      if(row.kind==='final'||row.kind==='projection')late.add(row.target);
      if(row.kind==='constraint'||row.kind==='path')rules.add(row.target);
    }
  }
  for(const row of a.propertyTracks??[])if(local(row)){
    const {target,channel}=row,names=fields.get(target)??new Set();
    direct.add(target);
    if(row.kind==='final'||row.kind==='projection')late.add(target);
    if(row.kind==='final'||channel==='shear')mixed.add(target);
    for(const key of channel==='scale'?['scaleX','scaleY']:[channel]){
      if(names.has(key))mixed.add(target);
      names.add(key);
    }
    fields.set(target,names);
  }
  for(const b of rig.bones)for(const [key,drives] of Object.entries(b.drivers??{}))if(drives?.length){
    if(drives.some(d=>a.tracks[d.parameter]))direct.add(b.id);
    if(drives.length>1||fields.get(b.id)?.has(key)||!['x','y','angle'].includes(key)||
       drives.some(d=>params.has(d.parameter)||rig.parameters[d.parameter].repeat))mixed.add(b.id);
  }
  for(const c of rig.constraints??[])if(c.type==='physics'||rules.has(c.id)||c.type==='pin'||c.type==='limit'||
    c.drivers||c.type==='ik'&&!c.targetBone||c.type==='copy'&&!c.mixes)
    for(const id of writes(c))mixed.add(id);
  return {mixed,direct,late};
}

// Studio can project or override a bone after another constraint has read
// it. Once written as local keys that later result would be visible too early.
function includeLinked(rig,targets,late,auto){
  const map=new Map(rig.bones.map(b=>[b.id,b.parent])),rules=rig.constraints??[];
  for(const c of rules)for(const id of writes(c))late.add(id);
  function reaches(id,ids){
    for(;id!=null;id=map.get(id))if(ids.has(id))return true;
    return false;
  }
  for(let n=-1;n!==targets.size;){
    n=targets.size;
    const moved=new Set([...targets].filter(id=>late.has(id))),parents=new Set();
    for(const id of targets)addParents(parents,id,map);
    for(const c of rules){
      const own=writes(c),missing=own.filter(id=>!targets.has(id));
      if(!missing.length)continue;
      if(!some(own,parents)&&!reads(c).some(id=>reaches(id,moved)))continue;
      if(!auto)throw boneIssue('约束 '+c.id+' 需要完整受控骨链，缺少 '+missing.join('、'),
        '请在 bake.bones 加入 '+missing.join('、')+'，或用 true 一并合入相关约束');
      for(const id of missing)targets.add(id);
    }
  }
}

function selection(model,requested){
  const {rig}=model,{mixed,direct,late}=candidates(model),targets=new Set();
  const ids=new Set(rig.bones.map(b=>b.id));
  if(requested===true){
    for(const id of mixed)targets.add(id);
    if(!targets.size&&!direct.size)throw boneIssue('没有可合入的骨动作');
  }else{
    if(!Array.isArray(requested)||!requested.length)throw boneIssue('请选择要合入的骨');
    for(const id of requested){
      if(!ids.has(id))throw boneIssue('找不到骨 '+id);
      if(targets.has(id))throw boneIssue('重复选择骨 '+id);
      targets.add(id);
    }
  }
  includeLinked(rig,targets,late,requested===true);
  for(const id of targets)direct.delete(id);
  return {targets,direct,mixed};
}

function hierarchy(rig,targets,mixed){
  const affected=new Set(),rules=new Set(),parents=new Set(),map=new Map(rig.bones.map(b=>[b.id,b]));
  for(const id of targets){
    for(let b=map.get(id);b&&!affected.has(b.id);b=map.get(b.parent)){
      if(['rotation','orthogonal','stretch'].includes(b.inherit))throw boneIssue(b.id+' 的继承方式 '+b.inherit+' 无法导回',
        '请保留原生动作，或改用目标格式支持的继承方式后复核姿态');
      if(!targets.has(b.id)&&mixed.has(b.id))throw boneIssue('所选骨 '+id+' 依赖未合入的父骨 '+b.id,
        '请在 bake.bones 加入父骨 '+b.id+'，或用 true 合入全部混合骨');
      affected.add(b.id);
    }
    const parent=map.get(id).parent;
    if(parent&&!targets.has(parent))parents.add(parent);
  }
  for(const c of rig.constraints??[])if(some(writes(c),targets))rules.add(c.id);
  for(const outfit of rig.outfits??[])if(some(outfit.bones??[],affected)||some(outfit.constraints??[],rules))
    throw boneIssue('衣装 '+outfit.id+' 会改变受控骨或约束的启用状态','请拆成固定衣装的工程，或保留原生片段');
  return {rules,parents,affected};
}

function exclusive(model,targets,rules,slots){
  const {rig,viewCorrections}=model,parameters=new Set();
  const select=(items,ids,active)=>(items??[]).filter(r=>ids.has(r.id)===active);
  visitParameterFields({rig:{bones:select(rig.bones,targets,true),constraints:select(rig.constraints,rules,true)}},p=>parameters.add(p));
  const other={...rig,bones:select(rig.bones,targets,false),constraints:select(rig.constraints,rules,false),
    slots:rig.slots?.filter(s=>!slots?.targets.has(s.id)),parameterGroups:[]};
  visitParameterFields({rig:other,viewCorrections},id=>parameters.delete(id));
  return parameters;
}

export function bonePlan(model,bake,slots){
  if(!model.rig.bones?.length)throw boneIssue('工程没有可导出的层级骨骼');
  const {targets,mixed,direct}=selection(model,bake.bones);
  const {rules,parents,affected}=hierarchy(model.rig,targets,mixed);
  const parameters=exclusive(model,targets,rules,slots);
  const selected=r=>local(r)&&targets.has(r.target)||r.kind==='constraint'&&rules.has(r.target);
  return {targets,rules,parents,affected,parameters,selected,direct:direct.size};
}
