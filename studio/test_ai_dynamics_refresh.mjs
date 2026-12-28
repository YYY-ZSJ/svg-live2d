import assert from 'node:assert/strict';
import test from 'node:test';
import {blankProject} from './project-settings.mjs';
import {pendulumPreset} from './pendulum-presets.mjs';
import {documentSession} from './model.mjs';
import {planEdits} from './ai-edit.mjs';
import {createInstance,loadModel} from './web-runtime.mjs';
import {boneDeviation} from './pose-bake.mjs';

const bones=['mast','lamp'];
const projection=(peak)=>({kind:'projection',id:'edge',target:'lamp',channel:'scaleX',
  keys:[[0,1,'step'],[.341,peak,'step'],[.34104,0,'inverseStep'],[.52,.86],[.78,1]]});

function makePlant(space){
  const model=blankProject('行灯',200,100),{rig,animation}=model;
  animation.duration=1;animation.loop=false;
  rig.parameters={push:{min:-1,max:1},swing:{min:-90,max:90},trim:{min:-90,max:90}};
  model.pose={push:0,swing:0,trim:0};
  rig.bones=[{id:'mast',x:18,y:15,angle:15,length:60},
    {id:'lamp',parent:'mast',x:60,y:0,angle:4,length:38,drivers:{angle:[{parameter:'trim',gain:.7}]}}];
  rig.pendulums=[{...pendulumPreset(model,{parameter:'push',preset:'ribbon',outputs:['swing','trim'],count:2}),initial:'rest'}];
  rig.constraints=[{id:'aim',type:'ik',bones,target:[104,35],mix:.54},
    {id:'lag',type:'physics',bone:'lamp',frequency:2.8,damping:.7,inertia:.45,xMix:.1,yMix:.05,angleMix:.84,scaleXMix:.12,scaleYMix:.09,shearMix:.15}];
  animation.tracks.push=[[0,0],[.21,.8],[.45,-.53],[.81,.94],[1,0]];
  animation.propertyTracks=[{id:'target',kind:'constraint',target:'aim',channel:'targetX',keys:[[0,104],[.61,78],[1,105]]},projection(.85)];
  const s=documentSession(model);
  const recipe={dynamics:{bones,bake:{id:'take',space,from:.07,to:.93,fps:23,tolerance:.09,layer:true}}};
  s.dispatch(planEdits(s,recipe).command);
  s.dispatch({op:'motion-event',clip:'take',id:'spark',time:.33});
  return s;
}
const edits=[{op:'motion-key',name:'push',time:.45,value:1},{op:'property-set',id:'edge',value:projection(-.6)},
  {op:'property-key',id:'target',time:.61,value:95}];
const spec={bones:'lamp',bake:{id:'take',refresh:true,from:.237,to:.81,fps:23,tolerance:.09}};

function reopen(m){
  return documentSession(JSON.parse(JSON.stringify(m)));
}

function released(model,clip,ids){
  const out=structuredClone(model);
  const take=out.animation.clips.find(c=>c.id===clip);
  take.propertyTracks=take.propertyTracks.filter(t=>!ids.includes(t.target)||!['final','projection'].includes(t.kind));
  return out;
}

function compareWindow(old,source,target,{from,to,tolerance,refresh}){
  const times=Array.from({length:241},(_,i)=>((i*71)%241)/240);
  for(const t of [.07,.341,.34104,.52,.93,from,to,...refresh.range])times.push(t,t-1e-8,t+1e-8);
  const actors=[old,source,target].map(m=>createInstance(loadModel(m),{physicsClock:'timeline'}));
  let peak=0,outer=0;
  for(const t of times){
    const [prior,expected,actual]=actors.map(a=>a.seek(t).modeling);
    assert.deepEqual(actual.bonePhysics,expected.bonePhysics);
    assert.deepEqual(actual.bones.mast,prior.bones.mast);
    assert.deepEqual(actual.bones.mast,expected.bones.mast);
    const core=t>=from&&t<=to;
    if(!core&&t>refresh.range[0]&&t<refresh.range[1])continue;
    const desired=core?expected:prior;
    for(const key of ['bones','solvedBones']){
      const a=(actual[key]??actual.bones).lamp,b=(desired[key]??desired.bones).lamp;
      const d=boneDeviation(a,b,38);
      if(core)peak=Math.max(peak,d);
      else outer=Math.max(outer,d);
    }
  }
  assert.ok(peak<=tolerance,'重烘范围内峰差 '+peak);
  assert.ok(outer<1e-8,'重烘范围外峰差 '+outer);
}

for(const space of ['local','world']){
  test('A08 · '+space+' 重烘摆链、IK、六通道惯性和窄投影台阶，保留已冻结父级、历史与事件',()=>{
    const s=makePlant(space),original=structuredClone(s.model);
    const old=s.preview({op:'batch',commands:edits}).model;
    const source=released(old,'take',['lamp']);
    const {command,preview}=planEdits(s,{ops:edits,dynamics:spec});
    const {bake}=preview.dynamics;
    assert.equal(bake.space,space);
    assert.ok(bake.refresh.beforeError>50);
    assert.equal(bake.refresh.tracks,2);
    assert.ok(bake.refresh.outsideError<1e-8);
    assert.ok(bake.maxError<=.09);
    assert.deepEqual(s.model,original);
    s.dispatch(command);
    const again=reopen(s.model);
    const {clips,layers}=again.model.animation;
    assert.deepEqual(layers,old.animation.layers);
    assert.equal(clips.length,1);
    assert.deepEqual(clips[0].events,old.animation.clips[0].events);
    assert.deepEqual(clips[0].propertyTracks.filter(r=>r.target==='mast'),old.animation.clips[0].propertyTracks.filter(r=>r.target==='mast'));
    assert.deepEqual(again.model.rig,old.rig);
    compareWindow(old,source,again.model,bake);
    again.dispatch({op:'undo'});
    assert.deepEqual(again.model.animation,original.animation);
    again.dispatch({op:'redo'});
    assert.deepEqual(again.model.animation,s.model.animation);
    const update={op:'motion-key',name:'push',time:.45,value:-.77};
    const before=again.preview(update).model;
    const second=planEdits(again,{ops:[update],dynamics:{...spec,bake:{...spec.bake,to:.811,bridgeFrames:2}}});
    const proof=second.preview.dynamics.bake;
    assert.ok(proof.from>.237&&proof.to<.811);
    again.dispatch(second.command);
    compareWindow(before,released(before,'take',['lamp']),reopen(again.model).model,proof);
  });
}

test('A08 · 局部刷新拒绝共享层、变速、混合覆盖、错误空间与越界，不改原稿',()=>{
  const s=makePlant('world'),before=structuredClone(s.model);
  const plan=(fields,ops=[])=>planEdits(s,{dynamics:{...spec,bake:{...spec.bake,...fields}},ops});
  for(const fields of [{space:'local'},{bridgeFrames:-1},{bridgeFrames:9},{from:0},{id:'missing'},{layer:false},{refresh:false}])
    assert.throws(()=>plan(fields));
  for(const fields of [{enabled:false},{rate:-1},{loop:true},{mode:'add'},{weight:.55},{fadeIn:.1}])
    assert.throws(()=>plan({},[{op:'motion-layer',id:'take-take',...fields}]));
  assert.throws(()=>plan({},[{op:'motion-layer',id:'dup',clip:'take'}]),/唯一挂层/);
  const row=before.animation.clips[0].propertyTracks.find(r=>r.target==='lamp'&&r.kind==='final');
  assert.throws(()=>plan({},[{op:'property-set',id:'other',value:row}]),/另有最终姿态/);
  assert.throws(()=>plan({},[{op:'property-set',clip:'take',id:row.id,value:{
    keys:[[0,row.keys[0][1],'smooth'],[.86,row.keys.at(-1)[1]]]}}]),/曲线不能/);
  assert.deepEqual(s.model,before);
});

test('A08 · 硬切的外侧时钟不可分离时指向衔接帧，完整重烘允许后续动作接管',()=>{
  const s=makePlant('local'),old=structuredClone(s.model);
  const at={...spec,bake:{...spec.bake,to:.811}};
  assert.throws(()=>planEdits(s,{ops:edits,dynamics:at}),
    e=>e.at==='dynamics.bake.refresh'&&e.hint.includes('bridgeFrames'));
  assert.deepEqual(s.model,old);
  const row=old.animation.clips[0].propertyTracks.find(r=>r.kind==='final'&&r.target==='lamp');
  const ops=[...edits,{op:'motion-clip',id:'next',propertyTracks:[row]},
    {op:'motion-layer',id:'following',clip:'next',start:.93,end:1}];
  const result=planEdits(s,{ops,dynamics:{bones, bake:{id:'take',refresh:true}}});
  const {bake}=result.preview.dynamics;
  assert.deepEqual(bake.refresh.range,[.07,.93]);
  assert.equal(bake.refresh.outsideChecks,0);
  assert.ok(bake.refresh.beforeWorst.time>=.07&&bake.refresh.beforeWorst.time<=.93);
  s.dispatch(result.command);
  const again=reopen(s.model);
  assert.deepEqual(again.model.animation.clips[1].propertyTracks,[row]);
  assert.equal(again.model.animation.layers[1].id,'following');
});
