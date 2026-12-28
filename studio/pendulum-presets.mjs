import {rodDefaults,segmentOutputs} from './pendulum-planar.mjs';

export const pendulumPresets={
  fringe:{title:'刘海',count:2,length:23,frequency:4.6,damping:.78,mass:.65,inertia:.54},
  locks:{title:'长发',count:3,length:40,frequency:3.5,damping:.76,mass:1,inertia:.75},
  earring:{title:'耳坠',count:2,length:16,frequency:2.1,damping:.29,mass:1.7,inertia:.92},
  ribbon:{title:'丝带',count:4,length:26,frequency:2.9,damping:.55,mass:.45,inertia:.68},
  cape:{title:'披风',count:3,length:65,frequency:2.2,damping:.81,mass:2,inertia:.84}
};

export function pendulumPreset(model,{preset='locks',id=preset,parameter,outputs=[],count}){
  const settings=pendulumPresets[preset],param=model.rig.parameters[parameter];
  if(!Object.hasOwn(pendulumPresets,preset)||!param||!id.trim())throw Error('需要部位、摆链名称和输入参数');
  const {length,frequency,damping,mass,inertia}=settings;
  count??=settings.count;
  if(!Number.isInteger(count)||count<1||count>12)throw Error('预设可生成 1 至 12 段');
  const center=param.default??0,range=Math.max(center-param.min,param.max-center);
  const segments=Array.from({length:count},(_,i)=>({
    ...rodDefaults,length,frequency:frequency*(1-.3*i/Math.max(1,count-1)),damping,mass,inertia,
    ...(Array.isArray(outputs[i])?{outputs:structuredClone(outputs[i])}:{output:outputs[i]||id+'_'+(i+1)})
  }));
  return {id,solver:'planar',initial:'cycle',warmup:3,wind:[0,0],gravity:[0,980],
    inputs:[{parameter,channel:'angle',gain:18/(range||1)}],segments};
}

export function pendulumCommand(model,chain){
  const commands=[],used=new Set();
  for(const [i,rod] of chain.segments.entries())for(const {output,channel} of segmentOutputs(rod)){
    if(!output)throw Error('请填写第 '+(i+1)+' 段的输出参数');
    if(used.has(output))throw Error('多个摆段重复输出到 '+output);
    used.add(output);
    if(Object.hasOwn(model.rig.parameters,output))continue;
    const linear=channel==='x'||channel==='y',limit=linear?Math.ceil(2*(chain.segments[i].length??rodDefaults.length)):90;
    commands.push({op:'param.set',id:output,value:{label:chain.id+' · 第 '+(i+1)+' 段',
      min:-limit,max:limit,default:0,unit:linear?'':'°'},initial:0});
  }
  commands.push({op:'pendulum.set',value:chain});
  return {op:'batch',commands,expectRevision:model.revision};
}
