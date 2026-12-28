import {fields} from './ai-cues.mjs';
import {documentSession} from './model.mjs';
import {pendulumPresets} from './pendulum-presets.mjs';
import {physicsDefaults} from './bone-physics.mjs';
import {boneChannels} from './skeleton-transform.mjs';
import {outfitActivation} from './outfit-activation.mjs';
import {bakeBones} from './ai-dynamics-bake.mjs';

export const dynamicsHelp={
  usage:'骨物理和姿态烘焙用 ai 工程 do 请求，默认试算。可与 rig、cues、ops 同批提交。',
  example:{dynamics:{bones:'r3',count:3,preset:'ribbon',bake:{id:'sway',space:'local',tolerance:.1,layer:true}}},
  bones:'从末骨往上取 count 节，或填骨骼 ID 数组。预设按父子顺序追加原生物理。省略 preset 可调已有外力或只烘焙。',
  preset:'fringe、locks、earring、ribbon、cape。可改 mix、wind、gravity、frequency、damping、mass、inertia、initial。channels 可指定 x y angle scaleX scaleY shear 的响应权重。',
  force:'外力用 space（world、parent、bone）、forceX、forceY。省略 preset 时只改给定的静态项，null 复原，一骨有多条物理时填 id 前缀或单骨完整 ID。wind 和 gravity 固定世界轴。bake.space 单独指定记录空间。',
  bake:'可选 {id,space,from,to,fps,tolerance,layer}。默认 world、全主轴、30 fps、误差 0.1、只建片段。保护阶跃，按采样点和区间中点回读骨轴与末端。maxError 含当前套装的活动后代 followers，仍只给所选骨写键。',
  marks:'饰物末端或衣摆漂移时加 bake.marks:["capeTail"]，按绘片局部包围盒四角或全部网格顶点限制画布偏差。只看材料点用 [{target:"tassel",point:[0,93]}]。超差自动收紧减键，原画不动。',
  find:'find {kind:"skins",q:"capeTail",detail:true} 看驱动骨。weights 为整体权重，peakWeights 为各骨在单个顶点的最大份额，均列前五项。网格局部用 ai 工程 weights 查询。',
  isolate:'临时试力 dynamics:{bones:"end",forceX:-1450,bake:{id:"gust",isolate:true,from:0.4,to:0.6}}。只保存烘焙层，原有外力与约束不改。默认区间内各留一帧衔接，bridgeFrames:0 硬切。原速单层用 refresh:true，复用层用 instance。其他同批编辑照常保存。',
  refresh:'重烘已有满权层用 bake:{id,refresh:true,from,to,bridgeFrames:2}。沿用原空间，主轴秒，选区内两侧可各留几帧线性衔接，默认硬切。refresh.beforeError 与 maxError 比较修前修后。',
  instance:'共享、反向循环或变速层用 bake:{id:"gust2",instance:"return",from:2.1,to:2.8}。instance 是原图层 ID，id 是新返修片段。仅在主轴该段覆盖，不随原层移动。加 refresh:true 可重烘这份返修。'
};

function selectBones(rig,{bones,count,preset}){
  const index=new Map((rig.bones??[]).map(b=>[b.id,b]));
  let ids=bones;
  if(typeof bones==='string'){
    const n=count??1;
    if(!Number.isInteger(n)||n<1||n>index.size)throw Error('dynamics.count 需要有效的骨节数');
    ids=[];
    for(let b=index.get(bones);ids.length<n;b=index.get(b.parent)){
      if(!b)throw Error('末骨不存在或祖先不足 '+bones);
      ids.push(b.id);
    }
    ids.reverse();
  }else if(count!==undefined)throw Error('使用 count 时请指定一根末骨');
  if(!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length)throw Error('dynamics.bones 需要不重复的骨骼 ID');
  for(const [i,id] of ids.entries()){
    if(!index.has(id))throw Error('找不到骨骼 '+id);
    if(preset&&i&&index.get(id).parent!==ids[i-1])throw Error('物理链需要相邻的父子骨 '+id);
  }
  return ids;
}

const forceFields=['space','forceX','forceY'];

// Keep the original rule and its order. Animation keys and drivers can
// still override the edited rest values at their authored times.
function adjustForces(rig,{id,...settings},bones){
  const physics=rig.constraints?.filter(c=>c.type==='physics')??[];
  return bones.map(bone=>{
    const rules=physics.filter(c=>c.bone===bone&&
      (id===undefined||c.id===id+'.'+bone||bones.length===1&&c.id===id));
    if(rules.length!==1)throw Object.assign(Error(bone+' 匹配到 '+rules.length+' 条骨物理约束'),{
      at:'dynamics.id',hint:'用 find {"kind":"constraints"} 核对约束。id 可填链前缀或单根骨的完整约束 ID，新增请指定 preset'
    });
    const value={...rules[0]};
    for(const k of forceFields)if(Object.hasOwn(settings,k)){
      if(settings[k]===null)delete value[k];
      else value[k]=settings[k];
    }
    return {op:'constraint.set',id:value.id,value};
  });
}

function physicsCommands(model,spec,ids){
  const {bones,count,bake,preset,id='inertia',channels,...settings}=spec;
  if(!Object.hasOwn(pendulumPresets,preset))throw Error('需要有效的骨物理预设');
  const {frequency,damping,mass,inertia}=pendulumPresets[preset];
  const properties={type:'physics',frequency,damping,mass,inertia,initial:model.animation.loop?'cycle':'rest',...settings};
  if(channels!==undefined){
    fields(channels,boneChannels,'dynamics.channels');
    properties.angleMix=0;
    for(const [name,value] of Object.entries(channels))properties[name+'Mix']=value;
    if(!Object.values(channels).some(v=>v!==0))throw Error('请指定至少一个非零骨物理响应通道');
  }
  for(const k of forceFields)if(properties[k]===null)delete properties[k];
  const occupied=new Set(model.rig.constraints?.map(c=>c.id));
  return ids.map(bone=>{
    const key=id+'.'+bone;
    if(occupied.has(key))throw Error('约束已存在 '+key);
    return {op:'constraint.set',id:key,value:{...properties,id:key,bone}};
  });
}

function checkTrial(rig,commands,preset){
  if(!commands.length)throw Object.assign(Error('isolate 需要给临时外力或预设'),{
    at:'dynamics.bake.isolate',hint:'填 forceX、forceY、space 或 preset，普通烘焙请省略 isolate'
  });
  const active=outfitActivation(rig);
  for(const {id,value} of commands){
    const bone=active.bones.has(value.bone);
    if(!bone||!preset&&!active.constraints.has(id))
      throw Object.assign(Error((bone?id:value.bone)+' 在当前套装中未启用'),{
        at:bone?'dynamics.id':'dynamics.bones',hint:'先启用对应套装，或选择当前生效的骨和物理约束'
      });
  }
}

export function planDynamics(model,spec,emit){
  const shared=['bones','count','bake',...forceFields],preset=spec?.preset!==undefined;
  const forces=forceFields.some(k=>Object.hasOwn(spec??{},k));
  if(preset||forces)shared.push('id');
  fields(spec,preset?[...shared,'preset','channels','mix','wind','gravity','frequency','damping','mass','inertia','initial']:shared,'dynamics');
  const bones=selectBones(model.rig,spec);
  if(spec.space==='local')throw Object.assign(Error('骨物理外力不能使用 local'),{
    at:'dynamics.space',hint:'相对骨自身受力用 space:"bone"，按父骨记录姿态用 bake.space:"local"'
  });
  if(spec.id!==undefined&&(typeof spec.id!=='string'||!spec.id.trim()))throw Error('dynamics.id 需要有效的骨物理约束 ID 或前缀');
  const commands=preset?physicsCommands(model,spec,bones):
    forces?adjustForces(model.rig,spec,bones):[];
  if(!commands.length&&spec.bake===undefined)throw Error('dynamics 需要 preset、外力设置或 bake');
  const isolate=spec.bake?.isolate===true;
  if(isolate)checkTrial(model.rig,commands,preset);
  const source=commands.length?documentSession({...model}).preview({op:'batch',commands}).model:model;
  const report={boneCount:bones.length,bones:bones.slice(0,5),constraints:isolate?0:commands.length,preset:spec.preset,
    ...isolate&&{trialConstraints:commands.length}};
  if(forces)report[isolate?'trialForces':'baseForces']=commands.slice(0,3).map(({value:c})=>({
    id:c.id,space:c.space??'world',forceX:c.forceX??physicsDefaults.forceX,forceY:c.forceY??physicsDefaults.forceY
  }));
  const edits=isolate?[]:commands.map((cmd,i)=>[cmd,'dynamics.bones['+i+']']);
  if(spec.bake!==undefined)report.bake=bakeBones(source,spec.bake,bones,(cmd,where)=>edits.push([cmd,where]),isolate?model:source);
  for(const pair of edits)emit(...pair);
  return report;
}
