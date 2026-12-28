import {routeValue} from './face-response.mjs';

export function appendInteractionEvent(events,{type,track,clip,name}){
  events.push({type,track,clip,name});
  if(events.length>8)events.shift();
}

// This controller never owns the instance's clock. The host advances it once per frame.
export function interactionController(actor,{actions,pointer,inputs,point}){
  const commands=new Map(actions.map(a=>[a.name,a]));
  function trigger(name){
    const a=commands.get(name);
    if(!a)throw Error('未知互动动作 '+name);
    if(a.wear)actor.wear(a.wear);
    if(a.clear!=null)actor.clear(a.clear);
    if(a.clip)actor[a.queue?'queue':'play'](a.track,a.clip,a);
    if(a.values)actor.input('action:'+name,a.values,{priority:10,timeout:a.hold});
  }
  function pick(screen,ids=[]){
    const hits=new Set([...ids.map(id=>'#'+id),...actor.hitTest(screen)]);
    return actions.find(a=>a.hit?.some(id=>hits.has(id)))?.name;
  }
  function move(screen,timeout=Infinity){
    if(!pointer)return;
    const local=actor.toLocal(screen),values={};
    for(const {axis,route} of pointer.routes){
      values[route.target]=routeValue(route,(local[axis]-pointer.center[axis])/pointer.range[axis]);
    }
    actor.input('pointer',values,{smoothing:.055,timeout});
  }
  function leave(){if(pointer)actor.release('pointer');}
  function input(values,timeout=.8){
    if(!values||Array.isArray(values)||typeof values!=='object'||!Number.isFinite(timeout)||timeout<0)
      throw Error('输入需要键值对象和非负持续秒数');
    const changes=Object.entries(values);
    for(const [name,v] of changes){
      if(!Object.hasOwn(inputs,name))throw Error('未知外部输入 '+name);
      const {min,max}=inputs[name];
      if(!Number.isFinite(v)||v<min||v>max)throw Error(name+' 范围为 '+min+' 到 '+max);
    }
    for(const [name,v] of changes)
      actor.input('external:'+name,{[inputs[name].target]:v},{priority:3,timeout});
  }
  function sample(params=[]){
    const {pose}=actor.observe();
    const values=Object.fromEntries(params.map(id=>{
      if(!Object.hasOwn(pose,id))throw Error('未知采样参数 '+id);
      return [id,pose[id]];
    }));
    return {time:actor.time,values,wear:actor.previewWear().stack,
      ...point&&{point:actor.attachment(point)?.point??null}};
  }
  return {trigger,pick,move,leave,input,sample};
}
