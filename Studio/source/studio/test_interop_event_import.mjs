import test from 'node:test';
import assert from 'node:assert/strict';
import {blankProject} from './project-settings.mjs';
import {documentSession} from './model.mjs';
import {prepareImport,exportFormat} from './interop.mjs';
import {motionEventsBetween} from './motion-events.mjs';

const format='spine-4.2',blank=()=>blankProject('timeline',120,120);
const bytes=x=>Buffer.byteLength(JSON.stringify(x));
function source(count){
  const events=Array.from({length:count},(_,i)=>({name:'hit',time:(i+1)/32,int:i,string:'cue'}));
  return {skeleton:{spine:'4.2.22'},bones:[{name:'root'}],events:{hit:{}},animations:{take:{events}}};
}
function restore(data,legacy=false){
  const m=blank(),{command}=prepareImport(m,format,data,{animation:'take'});
  if(legacy){
    const clip=command.commands.find(c=>c.op==='motion-clip');
    command.commands=command.commands.flatMap(c=>c.op==='interop.events'?
      clip.events.map(e=>({op:'motion-event',...e})):[c]);
  }
  documentSession(m).dispatch(command);
  return JSON.parse(JSON.stringify(m));
}

test('Spine 事件导回 · 长录制整轨一次入栈，仍可逐键编辑和撤销',t=>{
  let previous=0;
  for(const count of [60,120,240,8192]){
    const data=source(count),model=restore(data),session=documentSession(model);
    const history=model.history.entries[0].deltas.filter(d=>d.path?.join('/')==='animation/events');
    assert.equal(history.length,1);
    assert.ok(bytes(model)<bytes(data)*10);
    if(previous&&count<=240)assert.ok(bytes(model)<previous*2.1);
    previous=bytes(model);
    const legacy=count<=240?restore(data,true):null;
    if(legacy){
      assert.deepEqual(model.animation,legacy.animation);
      const previousDeltas=legacy.history.entries[0].deltas;
      assert.equal(previousDeltas.filter(d=>d.path?.join('/')==='animation/events').length,count);
      assert.ok(bytes(legacy.history)>bytes(model.history));
    }
    t.diagnostic(JSON.stringify({count,input:bytes(data),studio:bytes(model),history:bytes(model.history),
      ...legacy&&{before:bytes(legacy),beforeHistory:bytes(legacy.history)}}));
    session.dispatch({op:'undo'});
    assert.deepEqual(model.animation,blank().animation);
    session.dispatch({op:'redo'});
    assert.equal(model.animation.events.length,count);
    const selected=model.animation.events.at(-1);
    session.dispatch({op:'motion-event',id:selected.id,payload:{int:17}});
    assert.equal(model.animation.events.at(-1).payload.int,17);
    assert.equal(model.animation.clips[0].events.at(-1).payload.int,count-1);
    session.dispatch({op:'undo'});
    assert.deepEqual(model.animation.events,model.animation.clips[0].events);
  }
});

test('Spine 事件导回 · 旧历史与新历史重开等价，保留同名同刻和原输入顺序',()=>{
  const data=source(8),keys=data.animations.take.events;
  keys[1].time=keys[2].time;keys.unshift(keys.pop());
  const old=restore(data,true),fresh=restore(data);
  assert.deepEqual(old.animation,fresh.animation);
  const expected=structuredClone(old.animation);
  for(const m of [old,fresh]){
    const session=documentSession(m);
    session.dispatch({op:'undo'});session.dispatch({op:'redo'});
    assert.deepEqual(m.animation,expected);
    const visible=motionEventsBetween(m,0,m.animation.duration,{includeStart:true});
    assert.deepEqual(visible.map(e=>e.payload.int),[0,1,2,3,4,5,6,7]);
    assert.deepEqual(exportFormat(m,format).data.animations.take.events.map(e=>e.int),[0,1,2,3,4,5,6,7]);
  }
});

test('Spine 事件导回 · 已有事件只能保留，错误时完整回滚',()=>{
  const data=source(4),model=blank(),session=documentSession(model);
  session.dispatch({op:'motion-event',id:'opening',time:0,name:'cue'});
  const original=structuredClone(model.animation.events);
  assert.throws(()=>prepareImport(model,format,data,{animation:'take'}),/主时间轴已有/);
  session.dispatch(prepareImport(model,format,data,{animation:false}).command);
  const clip=model.animation.clips[0].id,add={op:'interop.events',clip};
  assert.throws(()=>session.dispatch(add),/已有事件/);
  assert.deepEqual(model.animation.events,original);
  session.dispatch({op:'motion-event-remove',id:'opening'});
  const before=structuredClone(model);
  assert.throws(()=>session.dispatch({op:'batch',commands:[{op:'motion-settings',duration:.01},add]}),/事件/);
  assert.deepEqual(model,before);
  assert.throws(()=>session.dispatch({...add,clip:'none'}),/找不到/);
});
