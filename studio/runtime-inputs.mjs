import {parameterValue,parameterDelta} from './parameter-cycle.mjs';
// Low priorities apply first. Each input owns its filter state and a release envelope.
export function runtimeInputs(parameters){
  const sources=new Map();
  function input(id,values,{gain=1,offset=0,priority=0,weight=1,smoothing=0,timeout=Infinity,release=.1,mode='override'}={}){
    if(typeof id!=='string'||!id||![gain,offset,priority,weight,smoothing,release].every(Number.isFinite)||
      smoothing<0||release<0||weight<0||weight>1||!(timeout>=0)||typeof timeout!=='number'||!['add','override'].includes(mode))
      throw Error('实时输入设置无效');
    const targets=new Map();
    for(const [name,value] of Object.entries(values)){
      const v=value*gain+offset;
      if(!Object.hasOwn(parameters,name)||!Number.isFinite(value)||!Number.isFinite(v))throw Error('实时输入参数无效 '+name);
      targets.set(name,v);
    }
    const filtered=sources.get(id)?.filtered??new Map();
    sources.set(id,{targets,filtered,priority,mode,weight,smoothing,timeout,release,age:0});
  }
  function apply(pose,dt){
    for(const [id,s] of [...sources].sort((a,b)=>a[1].priority-b[1].priority)){
      s.age+=dt;
      const after=s.age-s.timeout,weight=s.weight*(after<=0?1:s.release?Math.exp(-after/s.release):0);
      if(weight<1e-7){sources.delete(id);continue;}
      for(const [name,target] of s.targets){
        const p=parameters[name],base=pose[name]??p.default??0;
        const prior=s.filtered.get(name)??(s.mode==='add'?0:base);
        const step=s.mode==='add'?target-prior:parameterDelta(p,target,prior);
        const v=s.smoothing?prior+step*(1-Math.exp(-dt/s.smoothing)):target;
        s.filtered.set(name,v);
        pose[name]=parameterValue(p,base+weight*(s.mode==='add'?v:parameterDelta(p,v,base)));
      }
    }
    return pose;
  }
  function release(id){
    const s=sources.get(id);
    if(s){s.timeout=0;s.age=0;}
  }
  return {input,apply,release,reset:()=>sources.clear()};
}
