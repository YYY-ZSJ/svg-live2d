import {openBatchStage} from './batch-stage.mjs';
import {batchPose} from './batch-pose.mjs';
import {attachmentQueries} from './runtime-queries.mjs';
import {frameLayout,measuredPlan,readSurfaces} from './batch-frame.mjs';
import {workerSource} from './batch-worker-source.mjs';

function channel({url,type}){
  const worker=new Worker(url,{type});
  let pending,closed,buffer,visible;
  function stop(error=new Error('并行舞台已释放')){
    closed=error;worker.terminate();pending?.reject(error);pending=buffer=visible=null;
  }
  worker.onerror=e=>stop(Error(e.message||'并行运行库加载失败'));
  worker.onmessageerror=()=>stop(Error('无法读取并行帧'));
  worker.onmessage=({data})=>{
    if(!pending)return;
    if(data.error)return stop(Error(data.error));
    // Restoration may redraw the current frame while the worker is busy.
    // Only the previous frame can be transferred back for reuse.
    buffer=visible;visible=data.buffer;pending.resolve(data);pending=null;
  };
  function send(message){
    if(closed)throw closed;
    return new Promise((resolve,reject)=>{
      pending={resolve,reject};
      worker.postMessage({...message,buffer},buffer?[buffer.buffer]:[]);
    });
  }
  return {send,stop,entries:new Set()};
}

const commands=['update','input','release','play','queue','clear','setMix','seek','wear','setLoop','resetPhysics','warmupPendulums'];

function participant(lane,id,pose,{onEvent,physicsClock}){
  const actions=[];
  let disposed=false,report,time=0,elapsed=0;
  function alive(){if(disposed)throw Error('角色实例已释放');}
  const entry={
    collect:()=>({id,physicsClock,commands:actions.splice(0)}),
    receive(data,layout,buffer,offset,events){
      if(disposed)return;
      readSurfaces(layout,pose.states,buffer,offset);
      report=pose.apply(data);
      time=data.time;elapsed=data.elapsed;
      if(onEvent)for(const event of data.events)events.push(()=>onEvent(event));
    }
  };
  lane.entries.add(entry);
  const actor={
    get elapsed(){return elapsed;},get time(){return time;},
    observe(){alive();return structuredClone(report);},
    ...attachmentQueries(()=>{alive();return {screen:pose.screen,attachments:report?.modeling.attachments??{}};}),
    dispose(){disposed=true;lane.entries.delete(entry);report=pose=null;actions.length=0;}
  };
  for(const name of commands)actor[name]=(...args)=>{alive();actions.push([name,structuredClone(args)]);};
  return actor;
}

// Commands enter the next update together. Draw only after every worker has
// returned that frame, then deliver events in actor insertion order.
export async function createParallelBatch(model,options={}){
  const {workers=Math.min(4,navigator.hardwareConcurrency||1),signal,profile=false}=options;
  if(!Number.isSafeInteger(workers)||workers<1||workers>navigator.hardwareConcurrency)
    throw Error('线程数应在 1 到 '+navigator.hardwareConcurrency+' 之间');
  const stage=await openBatchStage(model,options),lanes=[];
  const layout=frameLayout(stage.atlas.plan,stage.atlas.nested);
  let busy=false,disposed=false,next=0;
  const alive=()=>{if(disposed)throw Error('并行舞台已释放');};
  function dispose(){
    if(disposed)return;
    disposed=true;
    for(const lane of lanes)lane.stop();
    stage.dispose();
  }
  let source;
  try{
    source=workerSource();
    const measurements=measuredPlan(stage.atlas.plan);
    for(let i=0;i<workers;i++)lanes.push(channel(source));
    signal?.addEventListener('abort',dispose,{once:true});
    signal?.throwIfAborted();
    await Promise.all(lanes.map(lane=>lane.send({model,measurements,imports:source.imports})));
  }catch(error){dispose();signal?.throwIfAborted();throw error;}
  finally{source?.release();signal?.removeEventListener('abort',dispose);}

  function add(settings={}){
    alive();
    return stage.attach(settings,(screen,bind)=>{
      const id=next++,lane=lanes[id%workers];
      return participant(lane,id,bind(batchPose(model,stage.atlas,screen,true)),settings);
    });
  }
  async function solve(lane,dt){
    const entries=[...lane.entries],batch=entries.map(e=>e.collect());
    const response=await lane.send({dt,batch,profile});
    return {entries,batch,...response};
  }
  function commit({entries,batch,frames,buffer},delivered){
    for(let i=0;i<entries.length;i++){
      const events=[];
      entries[i].receive(frames[i],layout,buffer,i*layout.stride,events);
      if(events.length)delivered.set(batch[i].id,events);
    }
  }
  async function update(dt){
    alive();
    if(busy)throw Error('请等待上一帧并行更新完成');
    if(!Number.isFinite(dt)||dt<0)throw Error('步长需要非负秒数');
    busy=true;
    const delivered=new Map();
    let stats;
    try{
      const start=profile&&performance.now();
      const ready=await Promise.all(lanes.map(lane=>solve(lane,dt)));
      const received=profile&&performance.now();
      alive();
      for(const result of ready)commit(result,delivered);
      const applied=profile&&performance.now();
      stats=stage.render(profile?{
        barrierMs:received-start,workerMaxMs:Math.max(...ready.map(r=>r.workMs)),applyMs:applied-received
      }:undefined);
    }catch(error){dispose();throw error;}
    finally{busy=false;}
    for(const id of [...delivered.keys()].sort((a,b)=>a-b))for(const emit of delivered.get(id))emit();
    return stats;
  }
  return {canvas:stage.canvas,workers,add,update,dispose,get stats(){return stage.stats;}};
}
