import assert from 'node:assert/strict';
import test from 'node:test';
import {importedMesh,meshFixture} from './test_interop_mesh_fixture.mjs';
import {documentSession} from './model.mjs';
import {prepareImport,exportFormat} from './interop.mjs';
import {prepareEdit} from './ai-task.mjs';
import {weightsHelp,queryWeights,checkWeights} from './ai-weights.mjs';

const request=weightsHelp.deform,brush=request.weights.deform;
const json=v=>JSON.parse(JSON.stringify(v));
const near=([x,y],[u,v],e=1e-6)=>assert.ok(Math.hypot(x-u,y-v)<e,[x,y]+' != '+[u,v]);
const position=(m,material,at=.4)=>queryWeights(m,{id:'blue',at,material}).pick;
function verifyUndo(session,command,after){
  const original=json(session.model.animation);
  session.dispatch(command);
  const recovered=documentSession(json(session.model));
  assert.deepEqual(recovered.model.animation,json(after.animation));
  recovered.dispatch({op:'undo'});
  assert.deepEqual(recovered.model.animation,original);
  recovered.dispatch({op:'redo'});
  assert.deepEqual(recovered.model.animation,json(after.animation));
}

test('局部修形 · 护腕按画布校正 arm，保留另一骨、插值与其他衣装，导回重开复测',()=>{
  const {model,session}=importedMesh('swing'),before=structuredClone(model);
  const info=queryWeights(model,{id:'blue',at:.4,pick:brush.pick});
  assert.equal(info.deform.key,.4);
  assert.equal(info.deform.clock,Math.fround(.4));
  assert.equal(info.deform.keys,12);
  const {result,draft,command,times}=prepareEdit(session,request);
  const {deform,final}=result.weights;
  assert.deepEqual(model,before);
  assert.deepEqual(draft.model.rig,before.rig);
  assert.deepEqual(draft.model.animation.clips,before.animation.clips);
  assert.deepEqual(times,[0,.4,deform.span[1]]);
  assert.equal(deform.vertices,1);
  assert.equal(final.unresolved,0);
  assert.ok(final.error<1e-7);
  near(position(draft.model,info.material),[123,60]);
  const key=m=>m.animation.propertyTracks.find(r=>r.id===info.deform.track).keys[1];
  const a=key(model)[1][2][2],b=key(draft.model)[1][2][2];
  // The common corner's material coefficient is min(x/40,y/20). Its
  // arm share (0.5) cancels the source group's scale (2) before rotation.
  const dx=b.arm[0]-a.arm[0],dy=b.arm[1]-a.arm[1];
  const angle=-56*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
  const w=Math.min(info.material[0]/40,info.material[1]/20);
  near([w*(c*dx-s*dy),w*(s*dx+c*dy)],brush.move);
  key(before)[1][2][2].arm=b.arm;
  assert.deepEqual(draft.model.animation,before.animation);
  verifyUndo(session,command,draft.model);

  const {data,report}=exportFormat(draft.model,'spine-4.2',{});
  assert.ok(report.losses.some(v=>v.includes('同名片段变形')));
  const {model:target,options}=meshFixture(),load=documentSession(target);
  load.dispatch(prepareImport(target,'spine-4.2',json(data),{...options,animation:'swing'}).command);
  for(let i=0;i<=60;i++)near(position(target,info.material,i/60),position(draft.model,info.material,i/60));
});

test('局部修形 · 只在所选窗口新增渐变层，原动作和锁定权重无改动，终态变化必须复核',()=>{
  const {model,session}=importedMesh('swing');
  model.rig.skins[0].weightLocks={arm:[2]};
  const material=[35,15];
  const deform={id:'blue',at:.4,material,radius:32,move:[-3,2],clip:'pulse'};
  const weights={from:.2,to:.65,deform};
  const {draft,command,result,times}=prepareEdit(session,{weights});
  assert.deepEqual(times,[.2,.4,.65]);
  assert.deepEqual(model.rig,draft.model.rig);
  assert.deepEqual(model.animation.propertyTracks,draft.model.animation.propertyTracks);
  const read=m=>position(m,material);
  const [x,y]=read(model);
  near(read(draft.model),[x-3,y+2]);
  for(const t of [0,.1,.2,.65,.8,1])near(position(model,material,t),position(draft.model,material,t),1e-10);
  const edited=json(draft.model);
  edited.animation.layers.at(-1).enabled=false;
  assert.throws(()=>checkWeights(edited,weights,result.weights),e=>e.at==='weights.deform.move');
  assert.throws(()=>prepareEdit(documentSession(edited),{weights}),/已存在/);
  verifyUndo(session,command,draft.model);
});

test('局部修形 · 不插入不存在的主轴键，不改锚点，不向用户隐藏未解决翻面',()=>{
  const {model,session}=importedMesh('swing');
  const run=patch=>prepareEdit(session,{weights:{deform:{...brush,...patch}}});
  const small=run({key:false}).result.weights.deform;
  assert.deepEqual(small.span,[.4-1/30,.4+1/30]);
  assert.throws(()=>run({at:.41}),e=>e.at==='weights.deform.at'&&e.hint.includes('0.4'));
  assert.throws(()=>run({clip:'x'}),/clip/);
  assert.throws(()=>run({bone:'missing'}),/目标骨/);
  assert.throws(()=>run({move:[0,0]}),/非零/);
  assert.throws(()=>run({radius:1}),/独立顶点/);
  assert.throws(()=>run({material:[0,0]}),/pick/);
  assert.throws(()=>run({pick:[150,50]}),/网格外/);
  assert.throws(()=>run({move:[-125,30]}),/折叠|面积|重叠/);
  model.rig.skins[0].foldGuard={pins:[2]};
  assert.throws(()=>run({}),/独立顶点/);
  assert.equal(run({keepPins:false}).result.weights.deform.vertices,1);
});
