import assert from 'node:assert/strict';
import test from 'node:test';
import {elbowLesson} from './example-elbow.mjs';
import {flipArm} from './test_projection_scene.mjs';
import {grip} from './example-grip.mjs';
import {importedMesh} from './test_interop_mesh_fixture.mjs';
import {documentSession} from './model.mjs';
import {prepareEdit} from './ai-task.mjs';
import {queryWeights} from './ai-weights.mjs';

function verifyMotion(source,trial){
  const {deform,final}=trial.result.weights;
  const {id,at,material,move}=deform;
  const point=model=>queryWeights(model,{id,at,material}).pick;
  const [x,y]=point(source),[u,v]=point(trial.draft.model);
  const gap=Math.hypot(u-x-move[0],v-y-move[1]);
  assert.ok(gap<1e-4&&Math.abs(final.error-gap)<1e-10);
  assert.equal(final.unresolved,0);
  return deform;
}

test('局部修形 · 双骨 IK 和镜像投影后补偿画布位移，侧对镜头时拒绝',()=>{
  const model=flipArm(),session=documentSession(model);
  session.dispatch({op:'constraint.set',value:{id:'aim',type:'ik',bones:['upper','lower'],target:[95,70],mix:1}});
  const edit=at=>prepareEdit(session,{weights:{deform:{id:'sleeve',at,material:[65,2],radius:29,move:[2,1]}}});
  const original=structuredClone(model);
  for(const at of [.25,.5,1.25,1.5,2.1,2.45]){
    const trial=edit(at);
    verifyMotion(model,trial);
    if(at===2.1)assert.ok(trial.result.weights.final.corrected>0);
  }
  assert.throws(()=>edit(.75),e=>e.at==='weights.at'&&/侧对/.test(e.message));
  assert.deepEqual(model,original);
});

test('局部修形 · 查到满权滑块的局部时刻，再修正蓄力时的袖口金边',()=>{
  const m=grip(),s=documentSession(m);
  const query={id:'sleeve',pick:[182,149],radius:22};
  const run=(at,key)=>prepareEdit(s,{weights:{deform:{...query,at,move:[-5,2],key}}});
  const active=at=>queryWeights(m,{...query,at}).deform.active[0];
  assert.equal(active(.8).local,28/52);
  const {slider,clip,key}=active(1.6);
  assert.deepEqual([slider,clip,key],[true,'power-up',1]);
  assert.throws(()=>run(.8,clip),e=>e.at==='weights.deform.at'&&/0、1/.test(e.hint));
  assert.throws(()=>run(1.6),e=>e.at==='weights.deform.key'&&/power-up/.test(e.hint));
  const trial=run(1.6,clip),report=verifyMotion(m,trial);
  assert.equal(report.shared,true);
  assert.equal(report.vertices,6);
  assert.equal(trial.result.weights.samples,97);
  const original=structuredClone(m.animation);
  original.clips[0].propertyTracks[0].keys[1][1]=trial.command.commands[0].value;
  assert.deepEqual(trial.draft.model.animation,original);
  assert.deepEqual(trial.draft.model.rig,m.rig);
});

test('局部修形 · 反播层按局部键寻址，重用同一片段但不同步时拒绝猜测',()=>{
  const {model,session}=importedMesh();
  const clip=model.animation.clips[0].id;
  const layer={op:'motion-layer',clip,id:'return',start:0,end:1,offset:1,rate:-1};
  session.dispatch(layer);
  const patch={id:'blue',pick:[120,62],radius:32,at:.6};
  const hit=queryWeights(model,patch).deform.active[0];
  assert.deepEqual([hit.clip,hit.local,hit.key],[clip,.4,.4]);
  const run=()=>prepareEdit(session,{weights:{deform:{...patch,key:clip,move:[3,-2]}}});
  const before=verifyMotion(model,run());
  assert.equal(before.key,.4);
  session.dispatch({...layer,id:'outward',rate:1,offset:0});
  assert.throws(run,/多个局部时刻/);
});

test('局部修形 · 三片材料只添加一对层与片段，三个锚点同移，撤销恢复',()=>{
  const s=documentSession(elbowLesson()),initial=JSON.parse(JSON.stringify(s.model.animation));
  const deform={id:'sleeve',pick:[56,48],radius:17,move:[3,-2],at:1};
  const run=also=>prepareEdit(s,{weights:{from:.8,to:1.2,deform:{...deform,also}}});
  assert.throws(()=>run(['woven']),/重复/);
  assert.throws(()=>run(['lining','unseen']),/unseen/);
  const trial=run(['lining','trim']);
  const out=verifyMotion(s.model,trial);
  assert.equal(out.vertices,39);
  assert.equal(trial.command.commands.length,2);
  assert.equal(trial.command.commands[0].propertyTracks.length,3);
  for(const {id,material} of out.also){
    const {pick:[x,y]}=queryWeights(trial.draft.model,{id,at:1,material});
    assert.ok(Math.hypot(x-59,y-46)<1e-6);
  }
  s.dispatch(trial.command);
  const reborn=documentSession(JSON.parse(JSON.stringify(s.model)));
  reborn.dispatch({op:'undo'});
  assert.deepEqual(reborn.model.animation,initial);
});
