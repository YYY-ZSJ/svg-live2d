import {mapParameter} from './cubism-parameters.mjs';
import {physicsChoiceError} from './cubism-physics-review.mjs';
import {restorePendulum} from './cubism-pendulums.mjs';
import {checkPendulums} from './pendulums.mjs';
import {validParamId} from './parameter-id.mjs';
import {physicsHz} from './dynamics-solver.mjs';
import {rad} from './geometry.mjs';

// Match a small oscillation about the rest pose with Studio's damped rods.
// Delay is specified relative to a 30 Hz step. Mobility is the retained velocity ratio.
export const referenceHz=30;
const limit=(v,a,b)=>Math.min(b,Math.max(a,v));
const types={X:'x',Y:'y',Angle:'angle'};
function weight(row){
  if(!Number.isFinite(row.Weight)||row.Weight<0||row.Weight>100||typeof row.Reflect!=='boolean'||
    !Object.hasOwn(types,row.Type))throw Error('物理通道、反向或百分比无效');
  return row.Weight/100;
}

function rod({Radius:length,Mobility:retained,Delay,Acceleration},fps,losses){
  if(![length,Delay,retained,Acceleration].every(Number.isFinite)||length<.1||Delay<0||
     retained<0||retained>1||Acceleration<0)throw Error('摆段长度、响应时间、速度保留率或加速度无效');
  const rate=referenceHz*Delay,omega=rate*Math.sqrt(Acceleration/length);
  const frequency=limit(omega/(2*Math.PI),.1,physicsHz/6);
  const damping=limit(-Math.log(Math.max(retained,Number.EPSILON))*fps/(4*Math.PI*frequency),.02,5);
  const mass=limit(1/(Delay*Delay),.01,100);
  if(frequency===.1||frequency===physicsHz/6||damping===.02||damping===5||mass===.01||mass===100)
    losses.push('换算的频率、阻尼或质量达到 Studio 限制');
  return {length,frequency,damping,mass,inertia:retained,outputs:[]};
}

function input(row,link,normalization,losses){
  const channel=types[row.Type],w=weight(row);
  const {Minimum,Default,Maximum}=normalization?.[channel==='angle'?'Angle':'Position']??{};
  if(![Minimum,Default,Maximum].every(Number.isFinite)||Maximum<=Minimum)throw Error('缺少有效的输入归一化范围');
  const {p,gain,origin,name}=link;
  const mid=(p.max+p.min)/2,sign=(row.Reflect?1:-1)*(channel==='angle'?-1:1)*Math.sign(gain);
  if(Math.abs((Minimum+Maximum)/2-Default)>1e-6||Default!==0||Math.abs(origin-mid)>1e-6)
    losses.push(name+' 输入采用范围中点及线性斜率');
  return {parameter:name,channel,center:mid,gain:sign*w*(Maximum-Minimum)/(p.max-p.min)};
}

function output(row,target,segments,losses){
  const {Scale,VertexIndex:index}=row,segment=segments[index-1];
  if(!Number.isInteger(index)||!segment||!Number.isFinite(Scale))throw Error('输出的摆段序号或比例无效');
  const w=weight(row),angle=row.Type==='Angle';
  const gain=Scale*w*(angle?rad(1):1)*target.gain*(row.Reflect?-1:1);
  if(row.Type==='Y'||w!==1||target.p.default)losses.push(target.name+' 按默认姿态加权偏移，需复核输出基准');
  segment.outputs.push({output:target.name,gain,channel:angle?(index===1?'angle':'relative'):types[row.Type]});
}

function convert(setting,id,parameters,meta,options,losses){
  if(!Array.isArray(setting.Vertices)||setting.Vertices.length<2||!Array.isArray(setting.Input)||!Array.isArray(setting.Output))
    throw Error('需要输入、输出和至少两个顶点');
  const {Wind={X:0,Y:0},Gravity={X:0,Y:-1}}=meta.EffectiveForces??{};
  const fps=meta.Fps>0?meta.Fps:referenceHz,segments=setting.Vertices.slice(1).map(v=>rod(v,fps,losses));
  if(setting.Vertices.some((v,i)=>Math.abs(v.Position?.X??0)>1e-6||(i===0&&v.Position?.Y)))
    losses.push('非竖直初始位置已按根点和半径对齐');
  if(Gravity.X||Gravity.Y!==-1)losses.push('斜向、反向或非单位重力需手动调整');
  const chain={id,solver:'planar',initial:'rest',warmup:2,inputs:[],segments,
    wind:[Wind.X*referenceHz**2,Wind.Y*referenceHz**2],gravity:[0,0]};
  function target(ref){
    if(ref?.Target!=='Parameter')throw Error('只支持参数来源及输出');
    const result=mapParameter(parameters,ref.Id,options);
    if(!result)throw Error('此参数已跳过');
    return result;
  }
  // An absent force changes the whole chain. Missing output channels can be
  // reported independently without changing the motion of the remaining rods.
  for(const row of setting.Input){
    try{chain.inputs.push(input(row,target(row.Source),setting.Normalization,losses));}
    catch(error){throw Error('输入 '+row?.Source?.Id+' · '+error.message);}
  }
  for(const row of setting.Output){
    try{output(row,target(row.Destination),segments,losses);}
    catch(error){losses.push('输出 '+row?.Destination?.Id+' · '+error.message);}
  }
  return chain;
}

export function readPhysics(model,data,options={},native,selected){
  if(!native&&options.physics3!==undefined)throw physicsChoiceError('按组选择 physics3 仅用于 Studio 迁移包');
  if(native!==undefined){
    if(!Array.isArray(native)||!native.length)throw Error('迁移包原生摆链应为非空数组');
  }else if(data?.Version!==3||!Array.isArray(data.PhysicsSettings)||!data.Meta)throw Error('需要 Version 3 的 physics3.json');
  const losses=[],chains=[],commands=[],rig={...model.rig,pendulums:[...model.rig.pendulums??[]]};
  for(const setting of native??data.PhysicsSettings){
    const key=native?setting?.id:setting?.Id,notes=[];
    try{
      if(!key||typeof key!=='string')throw Error('缺少物理组 ID');
      const id=(options.prefix??'')+key;
      if(!validParamId(id)||rig.pendulums.some(c=>c.id===id))throw Error('摆链 ID 无效或已占用 '+id);
      const revision=selected?.get(key);
      const chain=native&&!revision?restorePendulum(setting,id,rig.parameters,options,notes):
        convert(revision??setting,id,rig.parameters,data.Meta,options,notes);
      if(revision&&chain.segments.reduce((n,s)=>n+s.outputs.length,0)!==revision.Output.length)
        throw Error('选定组缺少输出映射 · '+notes.join('、'));
      checkPendulums({...model,rig:{...rig,pendulums:[...rig.pendulums,chain]}});
      rig.pendulums.push(chain);commands.push({op:'pendulum.set',value:chain});
      chains.push({id,inputs:chain.inputs,segments:chain.segments,
        ...selected?.size&&{source:revision?'physics3':'native'}});
    }catch(error){
      // A selected replacement must not displace a neighbouring native chain.
      if(selected?.size)throw Error(key+' · 未建立摆链 · '+error.message);
      notes.push('未建立摆链 · '+error.message);
    }
    for(const text of new Set(notes))losses.push((key??'未知设置')+' · '+text);
  }
  const report={chains,losses};
  if(native&&selected?.size!==native.length)report.native=true;
  if(!native||selected?.size)report.approximation='按小角度频率和速度衰减换算。用 Studio 二维摆链求解，需复核风、重力和大角度响应。';
  return {command:commands.length?{op:'batch',commands}:null,report};
}
