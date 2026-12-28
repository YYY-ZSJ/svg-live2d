import {bindingProposal,bindingPrecision,boundsAxis} from './structure-commands.mjs';
import {curveIdFor} from './modeling-structure-bind.mjs';
import {sourceFingerprint} from './source-identity.mjs';

export function pinChoices({rig,structure}){
  const byId=new Map((structure?.parts??[]).map(p=>['auto/'+p.id,p]));
  const choices=[];
  for(const bone of rig.bones??[]){
    const part=byId.get(bone.id),driver=bone.drivers?.angle?.[0];
    if(part?.targets.length&&driver)
      choices.push({id:part.id,target:part.targets[0],targets:[...part.targets],kind:part.kind,
        axis:structuredClone(part.axis??boundsAxis(part.bounds)),parameter:driver.parameter,gain:driver.gain,parentBone:bone.parent});
  }
  return choices;
}

function sameFields(a,b){
  if(a===b)return true;
  if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
  const keys=Object.keys(a);
  return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&sameFields(a[k],b[k]));
}

// Recreate the original rigid proposal. A matching name alone cannot authorize
// replacing a hand-edited transform, a cage, a locked weight or another driver.
function checkPrior(model,choice){
  const {rig}=model,bone='auto/'+choice.id;
  const changes=bindingProposal(model,choice);
  const prior=rig.bones.find(b=>b.id===bone);
  const skins=new Map((rig.skins??[]).map(s=>[s.id,s]));
  const expected=changes.find(c=>c.op==='skeleton.set')?.value;
  const originals=changes.filter(c=>c.op==='skin.set').map(c=>[c.value,skins.get(c.value.id)]);
  if(!Number.isFinite(prior.angle)||!Number.isFinite(prior.length)||changes.length!==choice.targets.length+1||
    !sameFields(expected,{...prior,...bindingPrecision(prior)})||originals.length!==choice.targets.length||
    originals.some(([expected,skin])=>!sameFields(expected,skin)))
    throw Error('旧绑定已调整或含其他控制，请在骨骼与蒙皮面板核对后再修改');
  return new Set(originals.map(([,skin])=>skin));
}

function checkTargets(rig,id,prior,targets,originals){
  const bone='auto/'+id,chosen=new Set(targets);
  const names=new Set(targets.map(target=>bone+'/'+target));
  if((rig.bones?.some(b=>b.id===bone)&&id!==prior?.id)||
    rig.skins?.some(s=>!originals.has(s)&&(chosen.has(s.target)||names.has(s.id)||s.id===bone+'/'+s.target))||
    rig.curves?.some(c=>chosen.has(c.target)||c.id===curveIdFor({id},c.target))||rig.meshLinks?.some(l=>chosen.has(l.target)))
    throw Error('目标已有绑定，请选取要替换的刚性绑定或先核对现有蒙皮');
}

export function pinPlan(model,{target,targets=[target],kind,parameter,root,tip,angle,replace,note,reviewer}){
  if(!Array.isArray(targets)||!targets.length||targets.some(t=>typeof t!=='string'||!t)||new Set(targets).size!==targets.length||
    (target!==undefined&&targets[0]!==target))throw Error('请指定不重复的绘片，并将主绘片放在首位');
  if(typeof parameter!=='string'||!parameter.trim()||!kind||['unknown','background'].includes(kind))throw Error('请指定绘片、可动归属和驱动参数');
  if(![root,tip].every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite))||
    (root[0]===tip[0]&&root[1]===tip[1]))throw Error('请从支点拖到不同的骨端');
  if(angle!==undefined&&(!Number.isFinite(angle)||Math.abs(angle)>180))throw Error('姿态角度需在正负 180° 内');
  const prior=replace&&pinChoices(model).find(p=>p.id===replace);
  if(replace&&!prior)throw Error('找不到待替换的刚性绑定');
  if(prior&&prior.parameter!==parameter)throw Error('替换时请保留原驱动参数');
  const originals=prior?checkPrior(model,prior):new Set();
  const primary=targets[0],parts=model.structure?.parts??[];
  const key=prior?.target===primary?prior.id:primary;
  const localId='review/pin-'+primary;
  const part=parts.find(p=>p.id===key&&sameFields(p.targets,targets))??
    parts.find(p=>p.id===localId&&p.origin==='local-selection'&&sameFields(p.targets,targets));
  const id=part?.id??localId;
  const local=part??parts.find(p=>p.id===id);
  if(!part&&local&&(id!==prior?.id||local.origin!=='local-selection'||local.completion?.targets?.length))
    throw Error('已有同名复核部件，请先选取对应旧绑定');
  checkTargets(model.rig,id,prior,targets,originals);
  const commands=[],axis={root:[...root],tip:[...tip],basis:reviewer==='agent'?'agent-review':'local-review'};
  if(local?.axis?.rootJoint&&sameFields(root,local.axis.root)){
    axis.rootJoint=local.axis.rootJoint;axis.rootJointRevision=local.axis.rootJointRevision;
  }
  if(!reviewer&&!note?.trim()&&local?.confirmation?.note)note=local.confirmation.note;
  if(prior&&prior.id!==id){
    for(const skin of originals)commands.push({op:'skin.remove',id:skin.id});
    commands.push({op:'skeleton.remove',id:'auto/'+prior.id});
  }
  const record=part?{op:'structure.confirm',id,value:{kind,axis}}:
    {op:'structure.part',id:'pin-'+primary,targets:[...targets],kind,axis,...(local?.owner?{owner:local.owner}:{})};
  commands.push({...record,note,reviewer},{op:'structure.bind',id,parameter,poseAngle:angle,gain:prior?.gain,parentBone:prior?.parentBone});
  return {op:'batch',commands,expectRevision:model.revision,expectSourceFingerprint:sourceFingerprint(model)};
}
