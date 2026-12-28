import {buildKeyform} from './keyforms.mjs';
import {outlineTopology} from './outline-forms.mjs';

export function findOutline(rig,target,parameter){
  return rig.outlines?.find(f=>f.target===target&&f.axes.length===1&&f.axes[0].parameter===parameter);
}

// A new in-between key starts from the existing interpolation. Editing just
// the selected handles must not reset the rest of this path at that time.
export function outlineKey(rig,target,segments,edits,{parameter,at}){
  const axis=Object.hasOwn(rig.parameters,parameter)&&rig.parameters[parameter];
  if(!axis)throw Error('缺少参数 '+parameter+'，新轴可给 key.create:true');
  const rest=axis.default??Math.max(axis.min,Math.min(axis.max,0));
  if(!Number.isFinite(at)||at<axis.min||at>axis.max||at===rest)
    throw Error('轮廓键 at 需要参数范围内的非默认值');
  const old=findOutline(rig,target,parameter);
  const base='outline:'+target+':'+parameter;
  let id=old?.id??base;
  for(let n=2;!old&&rig.outlines?.some(f=>f.id===id);n++)id=base+':'+n;
  if(old&&(old.axes[0].influence||old.axes[0].repeat||old.topology!==outlineTopology(segments)))
    throw Error(id+' 自定义影响范围、循环轴或拓扑不符，不能覆盖');
  const form=old?structuredClone(old):{id,target,topology:outlineTopology(segments),refs:[],axes:[{parameter,keys:[rest]}],keys:[]};
  const positions=form.axes[0].keys;
  let key=form.keys.find(k=>k.at[0]===at);
  if(key?.locked||key?.generated)throw Error(id+' 所选格点不可直接修改');
  if(!key){
    const offsets=old?buildKeyform(old)({[parameter]:at}).offsets:[];
    while(offsets.length<form.refs.length)offsets.push([0,0]);
    key={at:[at],value:{offsets}};
    form.keys.push(key);
    form.keys.sort((a,b)=>a.at[0]-b.at[0]);
    if(!positions.includes(at)){positions.push(at);positions.sort((a,b)=>a-b);}
  }
  const indices=new Map(form.refs.map((ref,i)=>[ref.join(),i]));
  for(const {ref,by} of edits){
    let i=indices.get(ref.join());
    if(i===undefined){
      i=form.refs.length;
      form.refs.push(ref);
      for(const k of form.keys)k.value.offsets.push([0,0]);
    }
    key.value.offsets[i]=[...by];
  }
  return {op:'outline.set',value:form};
}
