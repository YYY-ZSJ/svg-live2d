import {buildKeyform} from './keyforms.mjs';
import {unit,mul} from './geometry.mjs';
import {planRig} from './rig-commands.mjs';
import {checkForm} from './modeling-check.mjs';

export function validateViewShapes(rig){
  const list=rig.viewShapes??[],seen=new Set();
  if(!Array.isArray(list))throw Error('视角修形需要有序列表');
  for(const f of list){
    if(typeof f.id!=='string'||!f.id.trim()||seen.has(f.id)||!rig.surfaces.some(s=>s.id===f.surface))throw Error('视角修形 ID 重复或失去所属表面');
    seen.add(f.id);checkForm(f,rig);
    if(f.keys.some(k=>Object.keys(k.value).some(n=>!['angle','move','scale'].includes(n))||k.value.scale?.some(v=>v<=0)))throw Error('视角局部修形支持平移、旋转和正缩放');
  }
}
export function viewKeys(rig,surface){
  const keys=(rig.viewShapes??[]).filter(f=>f.surface===surface).map(buildKeyform);
  return keys.length?pose=>keys.reduce((m,sample)=>mul(sample(pose).matrix,m),unit):null;
}
export function planViewKey(model,index,c){
  if(c.op!=='view.key')return null;
  const rig=model.rig,old=rig.viewShapes?.find(s=>s.id===c.id);
  if(!Array.isArray(c.at)||!c.at.every(Number.isFinite))throw Error('请选择修正视角的数字格点');
  if(!old&&(!Array.isArray(c.axes)||!c.axes.length||c.axes.some(id=>!Object.hasOwn(rig.parameters,id))))throw Error('请选择可用的视角参数轴');
  if(old&&(c.surface&&c.surface!==old.surface||c.axes&&JSON.stringify(c.axes)!==JSON.stringify(old.axes.map(a=>a.parameter))))throw Error('当前修形使用其他表面或参数轴，请另建修形');
  const axes=old?.axes??c.axes.map(parameter=>{
    const p=rig.parameters[parameter],rest=p.default??Math.max(p.min,Math.min(p.max,0));
    return {parameter,keys:[...new Set([p.min,rest,p.max])].sort((a,b)=>a-b)};
  });
  if(c.at.length!==axes.length||axes.some((a,i)=>!a.keys.includes(c.at[i])))throw Error('视角不在当前格点；可通过 binding.set 修改形状轴');
  const keys=(old?.keys??[]).filter(k=>!k.at.every((n,i)=>n===c.at[i]));
  if(c.value==null){
    if(!old||keys.length===old.keys.length)throw Error('该视角没有已写入的修正');
  }else keys.push({at:c.at,value:c.value});
  const surface=old?.surface??c.surface,pivot=c.pivot??old?.pivot??rig.surfaces.find(s=>s.id===surface)?.center;
  return planRig(model,index,{op:'binding.set',kind:'viewShape',value:{id:c.id,surface,pivot,axes,keys}});
}
