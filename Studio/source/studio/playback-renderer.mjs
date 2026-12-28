import {createBatch} from './batch-stage.mjs';
import {loadModel} from './web-runtime.mjs';

// The SVG stays mounted for tools, export and the first paused frame.
export function playbackRenderer({button,host,model,notify,requested=false}){
  let enabled=requested,active=false,slot,issue='';
  const full=[0,0,1,1];
  let rect=full;
  function crop(visible){
    rect=visible?.rect??full;
    host.style.inset=visible?visible.inset.map(v=>v+'px').join(' '):'';
    slot?.actor?.place(rect);
  }
  function status(){
    const busy=!!slot&&!slot.actor;
    button.setAttribute('aria-pressed',String(enabled));
    button.setAttribute('aria-busy',String(busy));
    button.dataset.state=active?'running':busy?'loading':slot?'ready':enabled?'armed':'off';
    button.title=issue||(!enabled?'启用 WebGL 2 预览。暂停及导出使用原始 SVG。':
      active?'正在使用 WebGL 2，点击返回 SVG':busy?'正在生成本机预览图集，点击取消':'播放时使用 WebGL 2，暂停后编辑 SVG');
  }
  function show(value){
    if(active===value)return;
    active=value;host.parentElement.classList.toggle('previewing',active);status();
  }
  function reset(){
    const previous=slot;
    slot=null;issue='';show(false);
    previous?.controller.abort();
    previous?.batch?.dispose();
    status();
  }
  function fail(error){
    enabled=false;reset();
    issue='已返回 SVG · '+error.message;
    status();notify(issue);
    return false;
  }
  const current=()=>slot&&slot.model===model()&&slot.revision===slot.model.revision&&slot.ratio===devicePixelRatio;
  async function build(next){
    let batch;
    try{
      const start=performance.now();
      batch=await createBatch(loadModel(next.model),{host,signal:next.controller.signal});
      if(next!==slot){batch.dispose();return false;}
      if(!current()){batch.dispose();reset();return false;}
      const actor=batch.add({rect,physicsClock:'timeline'});
      Object.assign(next,{batch,actor,compileMs:performance.now()-start});
      status();
      return true;
    }catch(error){
      batch?.dispose();
      return next===slot?fail(error):false;
    }
  }
  function prepare(){
    if(!enabled)return Promise.resolve(false);
    if(current())return slot.ready;
    reset();
    const source=model(),next={model:source,revision:source.revision,ratio:devicePixelRatio,controller:new AbortController(),frames:0};
    slot=next;status();
    next.ready=build(next);
    return next.ready;
  }
  function frame(pose,context){
    if(!enabled)return;
    if(!current())prepare();
    if(!slot?.actor)return;
    try{
      const report=slot.actor.previewPose(pose,context);
      slot.time=context?.time??context?.sequenceTime;
      const stats=slot.batch.render();
      if(stats.contextLost)throw Error('WebGL 设备已断开，可重新启用预览');
      if(slot.model.rig.sharedEdges?.length)report.modeling.sharedEdgeUnits='svg';
      slot.frames++;show(true);
      return report;
    }catch(error){fail(error);}
  }
  function hide(){const was=active;show(false);return was;}
  function state(){
    return {enabled,active,ready:!!slot?.actor,loading:!!slot&&!slot.actor,issue,frames:slot?.frames??0,
      revision:slot?.revision,time:slot?.time,compileMs:slot?.compileMs,stats:slot?.batch?.stats};
  }
  function set(value){
    if(typeof value!=='boolean')throw Error('预览开关需要布尔值');
    enabled=value;
    if(value)return prepare();
    reset();return Promise.resolve(false);
  }
  const screen=()=>active?slot.actor.screenMatrix():null;
  status();
  return {set,reset,prepare,frame,hide,state,screen,crop,get enabled(){return enabled;},get active(){return active;}};
}
