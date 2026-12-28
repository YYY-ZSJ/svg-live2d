import {externalId} from './interop-spine-tracks.mjs';

const modes={
  normal:['normal','over'],multiply:['multiply','over'],screen:['screen','over'],
  additive:['add-glow','disjoint']
};

export function readBlends(rig,slots,losses){
  const commands=[];
  for(const {slot,record,empty} of slots){
    if(!slot.blend||slot.blend==='normal')continue;
    if(!Object.hasOwn(modes,slot.blend)){losses.push(slot.name+' 不识别混合模式 '+slot.blend);continue;}
    const [mode,alphaMode]=modes[slot.blend];
    for(const [key,target] of Object.entries(record.choices)){
      if(key===empty)continue;
      const id=externalId('SpineBlend',slot.name,key);
      if(rig.composites?.some(r=>r.target===target||r.id===id)){
        losses.push(slot.name+'/'+key+' 有既存合成规则，保留原设置');continue;
      }
      commands.push({op:'composite.set',value:{id,target,mode,alphaMode}});
    }
  }
  return commands;
}

function blendName(rule){
  if(!rule)return 'normal';
  if(rule.parameter!=null||(rule.alpha??1)!==1)return;
  return Object.keys(modes).find(k=>modes[k][0]===(rule.mode??'normal')&&modes[k][1]===(rule.alphaMode??'over'));
}

export function writeBlends(rig,slots,supported,losses){
  const byTarget=new Map(rig.composites?.map(r=>[r.target,r]));
  for(const dest of slots){
    if(!supported.has(dest.name))continue; // Geometry-only slots have no drawing blend.
    const {slot,empty}=supported.get(dest.name);
    const targets=Object.entries(slot.choices).filter(([k])=>k!==empty).map(([,target])=>target);
    const names=new Set(targets.map(id=>blendName(byTarget.get(id))));
    if(names.size!==1||names.has(undefined)){
      losses.push(slot.id+' 各附件合成规则不同或混合设置不支持，按普通槽位导出');continue;
    }
    const [blend]=names;
    if(blend!=='normal')dest.blend=blend;
    for(const target of targets)byTarget.delete(target);
  }
  for(const rule of byTarget.values())losses.push('原生 composites（部件合成）未映射 '+rule.id);
}
