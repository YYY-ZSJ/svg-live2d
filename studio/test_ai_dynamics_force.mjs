import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {documentSession} from './model.mjs';
import {planDynamics} from './ai-dynamics.mjs';
import {planEdits} from './ai-edit.mjs';
import {createInstance,loadModel} from './web-runtime.mjs';
import {boneDeviation} from './pose-bake.mjs';

const rig=()=>JSON.parse(readFileSync(new URL('./examples/ai-latch.svgrig.json',import.meta.url)));
const chain={bones:'end',count:2};
const run=m=>createInstance(loadModel(m),{physicsClock:'timeline'});
const reopen=s=>documentSession(JSON.parse(JSON.stringify(s.model)));

function apply(s,dynamics){
  const {command,preview}=planEdits(s,{dynamics});
  s.dispatch(command);
  return preview.dynamics;
}

test('AI 骨物理 · 外力按镜像、非均匀缩放和切变后的单位轴叠加，风与重力始终沿世界轴',()=>{
  for(const space of ['world','parent','bone']){
    const m=rig();
    m.rig.constraints=m.rig.constraints.filter(c=>c.type!=='physics');
    const s=documentSession(m);
    const report=apply(s,{...chain,preset:'cape',space,forceX:500,forceY:-90,wind:24,gravity:13});
    assert.deepEqual(report.baseForces.map(c=>c.id),['inertia.fold','inertia.end']);
    const actor=run(reopen(s).model);
    try{
      const {bones,bonePhysics}=actor.seek(0).modeling;
      for(const {id,parent} of m.rig.bones.slice(1)){
        const [a,b,c,d]=space==='world'?[1,0,0,1]:bones[space==='parent'?parent:id];
        const [x,y]=bonePhysics['inertia.'+id].force;
        const u=500/Math.hypot(a,b),v=-90/Math.hypot(c,d);
        assert.ok(Math.hypot(x-24-u*a-v*c,y-13-u*b-v*d)<1e-10,space+' '+id);
      }
    }finally{actor.dispose();}
  }
});

test('AI 骨物理 · 单分量改动、清零和复原保留其他轴、约束、驱动和时间键',()=>{
  const m=rig(),end=m.rig.constraints.at(-1);
  Object.assign(end,{solver:'steps',rate:60,wind:11,gravity:-5,tip:[20,3],limit:12});
  m.animation.propertyTracks.push({kind:'constraint',id:'gust',target:end.id,channel:'forceY',keys:[[0,45],[1,120]]});
  const s=documentSession(m),original=structuredClone(s.model);
  const report=apply(s,{bones:'end',forceX:0});
  assert.deepEqual(report.baseForces,[{id:end.id,space:'bone',forceX:0,forceY:90}]);
  const expected=structuredClone(original.rig);
  expected.constraints.at(-1).forceX=0;
  assert.deepEqual(s.model.rig,expected);
  apply(s,{bones:'end',id:end.id,space:null,forceX:null});
  delete expected.constraints.at(-1).space;
  delete expected.constraints.at(-1).forceX;
  const again=reopen(s);
  assert.deepEqual(again.model.rig,expected);
  assert.deepEqual(again.model.animation,original.animation);
  again.dispatch({op:'undo'});again.dispatch({op:'undo'});
  assert.deepEqual(again.model.rig,original.rig);
});

test('AI 骨物理 · 调两段父空间外力和重烘世界姿态同批撤销，回读选区及左右两端',t=>{
  const s=documentSession(rig());
  apply(s,{...chain,bake:{id:'shine',layer:true,tolerance:.08}});
  const prior=structuredClone(s.model);
  const {bake,baseForces}=apply(s,{...chain,id:'drag',space:'parent',forceX:-1450,
    bake:{id:'shine',refresh:true,from:.4,to:.6,bridgeFrames:1,tolerance:.08}});
  assert.equal(bake.space,'world');
  assert.ok(bake.refresh.beforeError>5&&bake.maxError<.08);
  const reopened=reopen(s),after=structuredClone(reopened.model);
  const expected=structuredClone(prior.rig);
  for(const c of expected.constraints)if(c.type==='physics')Object.assign(c,{space:'parent',forceX:-1450});
  assert.deepEqual(after.rig,expected);
  assert.deepEqual(baseForces.map(c=>c.forceY),[90,90]);
  const released=structuredClone(after);
  released.animation.layers[0].enabled=false;
  const actors=[prior,released,after].map(run);
  const times=[.5003,.5005,.5007,...Array.from({length:241},(_,i)=>bake.from+(bake.to-bake.from)*((i*73)%241)/240)];
  const outside=[0,.1,.39999,.4,.6,.60001,.8,1];
  let peak=0,outer=0;
  try{
    for(const time of [...times,...outside]){
      const inside=time>=bake.from&&time<=bake.to;
      const a=actors[inside?1:0].seek(time).modeling.bones,b=actors[2].seek(time).modeling.bones;
      for(const {id,length} of prior.rig.bones){
        const diff=boneDeviation(a[id],b[id],length);
        if(inside)peak=Math.max(peak,diff);
        else outer=Math.max(outer,diff);
      }
    }
  }finally{actors.forEach(a=>a.dispose());}
  assert.ok(peak<=.08&&outer<1e-10);
  reopened.dispatch({op:'undo'});
  assert.deepEqual(reopened.model.rig,prior.rig);
  assert.deepEqual(reopened.model.animation,prior.animation);
  reopened.dispatch({op:'redo'});
  assert.deepEqual(reopened.model.rig,after.rig);
  assert.deepEqual(reopened.model.animation,after.animation);
  t.diagnostic(JSON.stringify({inside:times.length,peak,outside:outside.length,outer,before:bake.refresh.beforeError}));
});

test('AI 骨物理 · 多条物理需选前缀或约束名，缺失、坐标误填、非数值均不应落半条命令',()=>{
  const m=rig();
  m.rig.constraints.push({...m.rig.constraints.at(-1),id:'gust'});
  const prior=structuredClone(m);
  let emitted=0;
  const attempt=spec=>planDynamics(m,{bones:'end',forceY:22,...spec},()=>emitted++);
  for(const bad of [{},{id:'missing'},{id:'drag',space:'local'},{id:'drag',forceX:'2'},
      {id:'drag',forceY:Infinity},{id:''},{...chain,id:'gust'},{preset:'locks',space:'screen'}])
    assert.throws(()=>attempt(bad));
  assert.throws(()=>attempt({id:'drag',space:'local'}),e=>e.at==='dynamics.space'&&e.hint.includes('bake.space'));
  assert.equal(emitted,0);
  assert.deepEqual(m,prior);
  assert.deepEqual(attempt({id:'gust'}).baseForces,[{id:'gust',space:'bone',forceX:-248,forceY:22}]);
  assert.equal(emitted,1);
});
