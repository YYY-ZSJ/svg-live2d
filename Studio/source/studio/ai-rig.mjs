import {fields} from './ai-cues.mjs';
import {chainFromRest} from './modeling-chain.mjs';
import {rad} from './geometry.mjs';
import {rigTargets} from './ai-rig-targets.mjs';
import {checkRig} from './ai-rig-check.mjs';

export const rigHelp={
  usage:'ai 工程 do 请求 [--out 新工程]。默认试算，默认开启网格防翻。',
  example:{rig:{id:'arm',points:[[20,40],[80,40],[130,45]],targets:['sleeve',{id:'hand',bone:'arm2'}],ik:[[0,130,45],[.5,95,85],[1,130,45]]}},
  rigid:{rig:[{id:'head',root:[120,160],targets:['face','cap']},{id:'eye',parent:'head',root:[125,80],targets:['iris']}]},
  parts:'同批补画用顶层 create，查 ai help svg draw。多刚体骨架用列表，父骨先写。每项按原画坐标用 root 到 tip 定骨轴，targets 列跟随的绘片。省略 tip 时轴向水平向右，长一个单位。keys.bones 的 angle 是父骨坐标系内的绝对角，dAngle 从静止局部角偏转。',
  chain:'points 为静止 SVG 根坐标。骨骼默认 id 加 1 起的序号，可指定 ids、parent。自动权重仅使用新骨链。',
  targets:'可写部件 ID，或 {id,grid:[列,行],bones,influences,falloff,bounds,guard}。bounds 为局部 [x,y,宽,高]。grid 每轴可用 1 到 32 的格数。非均匀网格每轴也可给 1 到 31 条递增的局部内部分割线，不含外边界。例 grid:[5,[119,121,130]]。刚性件用 {id,bone}。',
  ik:'末一或两骨。true 创建控制器，数组为 [秒,x,y] 列表，或 {keys,target,bend,mix,stretch,softness}。',
  check:'strict:true 加密检查，最多 129 点。拦截残余翻面、面积不足及末端误差超过 maxError 的取样，默认阈值 0.5 SVG 单位。'
};

function control(model,spec,chain,emit){
  const id=spec.id+'.ik',request=spec.ik;
  if(request===undefined||request===false)return;
  if(model.rig.constraints?.some(c=>c.id===id))throw Error('控制器已存在 '+id);
  const input=request===true?{}:Array.isArray(request)?{keys:request}:request;
  fields(input,['target','keys','bend','stretch','compress','softness','mix','uniform','preserveVolume'],'rig.ik');
  const target=input.target??spec.points.at(-1),bones=chain.slice(-2).map(b=>b.id);
  const bend=Math.sin(rad(chain.at(-1).angle))< -1e-9?-1:1;
  const {keys=[],...settings}=input;
  const value={id,type:'ik',bones,target,bend,mix:1,...settings};
  emit({op:'constraint.set',id,value},'rig.ik');
  const duration=model.animation.duration;
  if(!Array.isArray(keys)||keys.some((row,i)=>!Array.isArray(row)||row.length!==3||!row.every(Number.isFinite)
    ||row[0]<0||row[0]>duration||i>0&&row[0]<=keys[i-1][0]))
    throw Error('rig.ik.keys 需要时间递增的 [秒,x,y]，工程时长 '+duration);
  if(!keys.length)return {id,keys};
  const frames=keys[0][0]===0?keys:[[0,...target],...keys];
  for(const [index,channel] of ['targetX','targetY'].entries()){
    const track=id+'.'+channel;
    if(model.animation.propertyTracks?.some(r=>r.id===track))throw Error('属性轨已存在 '+track);
    const value={kind:'constraint',target:id,channel,keys:frames.map(row=>[row[0],row[index+1]])};
    emit({op:'property-set',id:track,value},'rig.ik.keys');
  }
  return {id,keys:frames};
}

function validateRig(model,rows,ik,strict,maxError){
  const result=checkRig(model,rows,ik,maxError,strict),{check}=result;
  if(strict&&!check.ok){
    const issue=check.first??check.miss??{samples:check.samples};
    const message=check.partial?check.hint:JSON.stringify(issue)+'，末端最大偏差 '+check.maxError+'，待修三角形 '+check.unresolved;
    const error=Error('骨架试算未通过 '+message);
    error.at=check.first?.target??(check.miss?'rig.ik':'rig');error.hint=check.hint;throw error;
  }
  return result;
}

function rigidParts(session,parts,emit){
  if(!parts.length)throw Error('rig 需要至少一个刚性部件');
  const ids=[],targets=[],locations=[];
  for(const [i,part] of parts.entries()){
    const where='rig['+i+']';
    try{
      const {id,root,tip,parent,targets:pieces}=fields(part,['id','root','tip','parent','targets'],where);
      if(!Array.isArray(root)||root.length!==2||!root.every(Number.isFinite))throw Error('root 需要 [x,y]');
      if(!Array.isArray(pieces)||!pieces.length||pieces.some(t=>typeof t!=='string'||!t.trim()))
        throw Error('targets 需要原画 ID 列表');
      if(typeof id!=='string'||!id.trim()||ids.includes(id))throw Error('骨 ID 为空或重复 '+id);
      const end=tip===undefined?[root[0]+1,root[1]]:tip;
      emit({op:'skeleton.chain',ids:[id],points:[root,end],parent:parent??null},where);
      ids.push(id);
      for(const [n,target] of pieces.entries()){
        targets.push({id:target,bone:id});
        locations.push(where+'.targets['+n+']');
      }
    }catch(error){error.at=where;throw error;}
  }
  return {ids,rows:rigTargets(session,{targets},ids,emit,locations)};
}

function chainPlan(session,spec,emit){
  const {id,points,parent}=spec;
  if(typeof id!=='string'||!id.trim()||!Array.isArray(points)||points.length<2)throw Error('rig 需要 id 和至少两个 points');
  const ids=spec.ids??points.slice(1).map((_,i)=>id+(i+1));
  const chain={op:'skeleton.chain',ids,points,parent:parent??null};
  const rest=chainFromRest(session.model.rig.bones??[],chain);
  emit(chain,'rig.points');
  return {ids,rows:rigTargets(session,spec,ids,emit),ik:control(session.model,spec,rest,emit)};
}

// A composed AI edit defers validation until cues and low-level edits are in place.
export function planRig(session,spec,emit,registerCheck){
  if(!Array.isArray(spec))fields(spec,['id','points','ids','parent','targets','ik','guard','strict','maxError'],'rig');
  const {id,strict=false,maxError=.5}=spec;
  if(typeof strict!=='boolean'||!Number.isFinite(maxError)||maxError<0)throw Error('rig.strict 需要布尔值，maxError 需要非负数');
  const commands=[],where=[];
  const add=(cmd,at)=>{commands.push(cmd);where.push(at);};
  const {ids,rows,ik}=Array.isArray(spec)?rigidParts(session,spec,add):chainPlan(session,spec,add);

  const verify=model=>validateRig(model,rows,ik,strict,maxError);
  let result;
  if(registerCheck)registerCheck(verify);
  else{
    try{result=verify(session.preview({op:'batch',commands}).model);}
    catch(error){error.at??=where[error.commandIndex]??'rig';throw error;}
  }
  commands.forEach((cmd,i)=>emit(cmd,where[i]));
  return {id,bones:ids.slice(0,8),boneCount:ids.length,skins:rows.length,control:ik?.id,keys:ik?.keys.length,...result};
}
