import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {documentSession} from './model.mjs';
import {planEdits} from './ai-edit.mjs';
import {boneDeviation} from './pose-bake.mjs';
import {motionEventsBetween} from './motion-events.mjs';
import {propertySampler} from './property-sampler.mjs';
import {createInstance,loadModel} from './web-runtime.mjs';

const read=name=>JSON.parse(readFileSync(new URL('./examples/ai-ribbon.'+name+'.json',import.meta.url)));
const events=(model,reverse=false)=>motionEventsBetween(model,reverse?3.5:0,reverse?0:3.5,{includeStart:true});
const reopen=model=>documentSession(JSON.parse(JSON.stringify(model)));

function callbackEvents(model){
  const out=[],actor=createInstance(loadModel(model),{onEvent:e=>out.push(e),physicsClock:'timeline'});
  for(const t of [0,1.5,2.38,2.5,3.5])actor.update(t-actor.elapsed);
  actor.dispose();
  return out;
}

function prepared(space='local'){
  const s=documentSession(read('svgrig')),setup=read('rig');
  setup.dynamics.bake.space=space;
  s.dispatch(planEdits(s,setup).command);
  s.dispatch(planEdits(s,read('repeat')).command);
  return s;
}

function replay(old,fixed,report){
  const {from,to,tolerance,refresh}=report,[start,end]=refresh.range;
  const free=reopen(old);
  for(const row of old.animation.clips[0].propertyTracks)if(row.target==='r3')
    free.dispatch({op:'property-remove',id:row.id,clip:'sway'});
  const actors=[old,free.model,fixed].map(m=>createInstance(loadModel(m),{physicsClock:'timeline'}));
  const [prior,after]=[old,fixed].map(propertySampler);
  const times=Array.from({length:169},(_,i)=>((i*37)%169)/48);
  for(const t of [1.5,start,from,2.38,2.5,2.5-.22/1.5,to,end,3.38])
    times.push(t-1e-8,t,t+1e-8);
  let outside=0,peak=0,moved=0;
  for(const time of times){
    const [base,expected,actual]=actors.map(a=>a.seek(time).modeling);
    assert.deepEqual(prior(time).orders,after(time).orders);
    assert.deepEqual(base.bones.r2,actual.bones.r2);
    assert.deepEqual(base.bonePhysics,actual.bonePhysics);
    const change=boneDeviation(base.bones.r3,actual.bones.r3,36);
    if(time<start||time>=end)outside=Math.max(outside,change);
    if(time>=from&&time<=to&&time<end){
      moved=Math.max(moved,change);
      peak=Math.max(peak,boneDeviation(expected.bones.r3,actual.bones.r3,36));
    }
  }
  assert.ok(moved>1,'未更新末节');
  assert.ok(peak<=tolerance,'重烘峰差 '+peak);
  assert.equal(outside,0);
  return {samples:times.length,peak,outside,moved};
}

for(const space of ['local','world']){
  test('单次返修 · 反放 1.5 倍过循环接缝，保留绘序、同刻事件、其他出场与撤销 '+space,t=>{
    const s=prepared(space),request=read('return');
    if(space==='world')s.dispatch({op:'property-set',clip:'sway',id:'side',
      value:{kind:'projection',target:'r3',channel:'scaleX',keys:[[0,.95],[.38,.84],[1.5,.93]]}});
    const prior=structuredClone(s.model);
    const old=s.preview({op:'batch',commands:request.ops}).model;
    const {command,preview}=planEdits(s,request);
    assert.deepEqual(s.model,prior);
    const {bake}=preview.dynamics;
    const clock=bake.refresh.instance;
    assert.equal(clock.clock,'master');
    assert.equal(clock.followsSource,false);
    assert.equal(clock.wraps,1);
    assert.ok(Math.abs(clock.local[0]-.525)<1e-12&&Math.abs(clock.local[1]-.975)<1e-12);
    assert.equal(bake.space,space);
    s.dispatch(command);
    const again=reopen(s.model),a=again.model.animation;
    assert.deepEqual(a.clips.slice(0,-1),prior.animation.clips);
    assert.deepEqual(a.layers.slice(0,-1),prior.animation.layers);
    assert.equal(a.layers.at(-1).rate,1);
    assert.equal(a.layers.at(-1).loop,false);
    assert.ok(a.clips.at(-1).propertyTracks.every(r=>['projection','final'].includes(r.kind)&&r.target==='r3'));
    for(const reverse of [false,true])assert.deepEqual(events(again.model,reverse),events(old,reverse));
    assert.deepEqual(events(old).filter(e=>e.at===2.5).map(e=>e.id),['entry','exit']);
    assert.deepEqual(callbackEvents(again.model),events(old).map(e=>({...e,type:'event'})));
    const result=replay(old,again.model,bake);
    t.diagnostic(JSON.stringify({space,...result,events:events(old).length,checks:bake.checks,before:bake.refresh.beforeError,after:bake.maxError}));
    again.dispatch({op:'undo'});
    assert.deepEqual(again.model.animation,prior.animation);
    again.dispatch({op:'redo'});
    assert.deepEqual(again.model.animation,s.model.animation);
  });
}

test('单次返修 · 正放半速、非零偏移、片段末尾右开，再次刷新不增加层',()=>{
  const s=prepared();
  s.dispatch({op:'motion-layer',id:'return',rate:.5,offset:.28,loop:false});
  const request=read('return');
  request.dynamics.bake.bridgeFrames=0;
  const plan=planEdits(s,request);
  s.dispatch(plan.command);
  const old=structuredClone(s.model);
  const update={op:'property-key',id:'gust',time:2.42,value:7000};
  const again={bones:'r3',bake:{id:'gust2',instance:'return',refresh:true}};
  const {preview,command}=planEdits(s,{ops:[update],dynamics:again});
  const {bake}=preview.dynamics;
  assert.deepEqual(bake.refresh.range,[2.15,2.85]);
  assert.equal(bake.refresh.instance.wraps,0);
  assert.ok(bake.refresh.instance.local[0]<bake.refresh.instance.local[1]);
  s.dispatch(command);
  const after=reopen(s.model).model;
  assert.deepEqual(after.animation.layers,old.animation.layers);
  assert.equal(after.animation.clips.length,2);
  assert.deepEqual(after.animation.clips[0],old.animation.clips[0]);
  assert.deepEqual(events(after),events(old));
  const compare=reopen(old);
  compare.dispatch(update);
  compare.dispatch({op:'motion-layer',id:plan.preview.dynamics.bake.layer,enabled:false});
  replay(compare.model,after,bake);
});

test('单次返修 · 不能写入无效的层、冲突的最终姿态、无可分辨时钟或夹持段',()=>{
  const s=prepared(),old=structuredClone(s.model);
  const plan=(props={},ops=[])=>{
    const {dynamics}=read('return');
    return planEdits(s,{ops,dynamics:{...dynamics,bake:{...dynamics.bake,...props}}});
  };
  for(const p of [{instance:'mist'},{instance:''},{id:'sway'},{refresh:true},{layer:false},{from:1.4},{to:3.6}])
    assert.throws(()=>plan(p));
  for(const change of [{enabled:false},{weight:0},{mode:'add'},{fadeIn:.9},{fadeOut:1},{loop:false},{rate:1e20},{rate:1200}])
    assert.throws(()=>plan({},[{op:'motion-layer',id:'return',...change}]));
  assert.throws(()=>plan({},[{op:'motion-layer',id:'dup',clip:'sway',start:2.4,end:2.48}]),/另有最终姿态/);
  assert.throws(()=>plan({},[{op:'outfit.set',value:{id:'extra',choices:{},bones:['r3'],constraints:['inertia.r3']}}]),/未启用/);
  assert.deepEqual(s.model,old);
});

test('独立返修 · 窄反向阶跃不能在新片段时钟上合并，调整起点后逐侧复验',()=>{
  const s=prepared(),before=structuredClone(s.model);
  const values={kind:'projection',target:'r3',channel:'scaleX',keys:[[0,1,'linear'],[.811,1,'inverseStep'],[.9,.2]]};
  const trial=from=>planEdits(s,{ops:[{op:'property-set',id:'edge',value:values}],
    dynamics:{bones:'r3',bake:{id:'patch',instance:'take-sway',from,to:1.1}}});
  assert.throws(()=>trial(.07),e=>e.message.includes('0.8110000000000002')&&e.hint.includes('from'));
  assert.deepEqual(s.model,before);
  const safe=trial(.08);
  s.dispatch(safe.command);
  const sample=propertySampler(reopen(s.model).model);
  assert.equal(sample(.811).projection.r3.scaleX,1);
  assert.ok(Math.abs(sample(.8110000000000002).projection.r3.scaleX-.2)<1e-12);
});

test('独立返修 · 更新须保留原层归属，不覆盖额外事件、其他引用或窗外内容',()=>{
  const s=prepared(),request=read('return');
  s.dispatch(planEdits(s,request).command);
  const before=structuredClone(s.model);
  const preview=(fields={},ops=[])=>planEdits(s,{ops,dynamics:{bones:'r3',
    bake:{instance:'return',id:'gust2',refresh:true,...fields}}});
  assert.throws(()=>preview({refresh:false}),/已存在/);
  assert.throws(()=>preview({from:2}),/原返修范围/);
  assert.throws(()=>preview({},[{op:'motion-event',clip:'gust2',id:'marker',time:.4}]),/额外内容/);
  assert.throws(()=>preview({},[{op:'motion-layer',id:'duplicate',clip:'gust2',start:0,end:.4}]),/独立更新/);
  assert.throws(()=>preview({},[{op:'motion-layer',id:'return',start:2.3}]),/原层已不覆盖/);
  assert.deepEqual(s.model,before);
  const same=preview();
  assert.equal(same.preview.dynamics.bake.refresh.bridgeFrames,2);
  assert.deepEqual(s.preview(same.command).model.animation,before.animation);
});
