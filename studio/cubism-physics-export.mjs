import {outlineLosses} from './interop-outline-losses.mjs';
import {channelId} from './parameter-id.mjs';
import {referenceHz} from './cubism-physics.mjs';
import {rodDefaults,segmentOutputs} from './pendulum-planar.mjs';
import {rad} from './geometry.mjs';

const vector=(X,Y)=>({X,Y});
const target=Id=>({Target:'Parameter',Id});
const range=v=>({Minimum:-v,Default:0,Maximum:v});
const type=channel=>channel==='x'?'X':channel==='y'?'Y':'Angle';

function mappedInputs(chain,parameters,losses){
  const rows=[],extents={Angle:0,Position:0};
  for(const {channel,parameter,gain,center} of chain.inputs){
    if(!['angle','x','y'].includes(channel)){
      losses.push('动态外力 '+channel+' 未映射');continue;
    }
    const p=parameters[parameter],key=channel==='angle'?'Angle':'Position';
    const amplitude=Math.abs(gain)*(p.max-p.min)/2;
    extents[key]=Math.max(amplitude,extents[key]);
    if(Math.abs((center??p.default??0)-(p.max+p.min)/2)>1e-6)losses.push(parameter+' 改为范围中点驱动');
    rows.push({key,amplitude,Source:target(p.channel??parameter),Type:type(channel),Reflect:channel==='angle'?gain<0:gain>=0});
  }
  const Input=rows.map(({key,amplitude,...row})=>({...row,Weight:100*amplitude/(extents[key]||1)}));
  return {Input,Normalization:{Angle:range(extents.Angle||1),Position:range(extents.Position||1)}};
}

function exportChain(chain,parameters,losses){
  const {Input,Normalization}=mappedInputs(chain,parameters,losses);
  if(!Input.length)throw Error('缺少可转换的位置或转角输入');
  const Vertices=[{Position:vector(0,0),Radius:0,Delay:0,Mobility:0,Acceleration:0}],Output=[];
  let y=0;
  for(const [i,segment] of chain.segments.entries()){
    const s={...rodDefaults,...segment},omega=2*Math.PI*s.frequency;
    const Delay=1/Math.sqrt(s.mass),Acceleration=(omega/(Delay*referenceHz))**2*s.length;
    const Mobility=Math.exp(-2*s.damping*omega/referenceHz);
    y+=s.length;
    Vertices.push({Position:vector(0,y),Mobility,Delay,Acceleration,Radius:s.length});
    if(Math.abs(Mobility-s.inertia)>1e-5||s.rest||s.limit!==rodDefaults.limit)
      losses.push('惯性按阻尼估算，静止角和限角不单独输出');
    for(const {output,channel='angle',gain=1} of segmentOutputs(segment)){
      const Type=type(channel),p=parameters[output];
      if(channel==='angle'&&i>0||channel==='relative'&&i===0)losses.push(output+' 按该段相对角近似');
      if(channel==='y'||p.default)losses.push(output+' 需要手动检查基准位置');
      Output.push({Destination:target(p.channel??output),VertexIndex:i+1,Type,
        Scale:Math.abs(gain)/(Type==='Angle'?rad(1):1),Weight:100,Reflect:gain<0});
    }
  }
  if(chain.mixParameter||chain.warmup||chain.initial==='cycle')losses.push('混合参数、预热和循环初态保留在 Studio');
  return {Id:chain.id,Input,Output,Vertices,Normalization};
}

export function writePhysics(model,options={},archive){
  const settings=[],losses=[];
  let wind;
  for(const c of model.rig.pendulums??[]){
    if(options.ids&&!options.ids.includes(c.id))continue;
    if(c.solver!=='planar'){losses.push(c.id+' 单轴弹簧不映射');continue;}
    const notes=[];
    try{
      settings.push(exportChain(c,model.rig.parameters,notes));
      wind??=c.wind;
      if(c.wind.some((v,i)=>v!==wind[i]))notes.push('多组风力不同，输出第一组静态风力');
      if(c.gravity.some(v=>v!==0))notes.push('独立重力近似为竖直单位方向');
    }catch(error){notes.push('未输出 · '+error.message);}
    for(const message of new Set(notes))losses.push(c.id+' · '+message);
  }
  if(!settings.length)throw Object.assign(Error('找不到可转换的二维摆链。'+losses.join('、')),{losses});
  if(!archive&&model.rig.outlines?.length){
    const channels=settings.flatMap(c=>[...c.Input.map(r=>r.Source.Id),...c.Output.map(r=>r.Destination.Id)]);
    losses.push(...outlineLosses(model,channels.map(id=>channelId(model.rig.parameters,id))));
  }
  const count=key=>settings.reduce((n,row)=>n+row[key].length,0);
  const Meta={PhysicsSettingCount:settings.length,TotalInputCount:count('Input'),TotalOutputCount:count('Output'),
    VertexCount:count('Vertices'),Fps:referenceHz,PhysicsDictionary:settings.map(({Id})=>({Id,Name:Id})),
    EffectiveForces:{Gravity:vector(0,-1),Wind:vector(...wind.map(v=>v/referenceHz**2))}};
  return {data:{Version:3,Meta,PhysicsSettings:settings},report:{chains:settings.length,losses,
    approximation:'换算目标为小角度频率、衰减和输出增益，外部运行效果请按原工程复核。'}};
}
