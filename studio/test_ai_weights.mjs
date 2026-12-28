import assert from 'node:assert/strict';
import test from 'node:test';
import {elbowFixture} from './test_elbow_fixture.mjs';
import {planEdits} from './ai-edit.mjs';
import {checkWeights,planWeights,weightsHelp} from './ai-weights.mjs';
import {weightTimes} from './ai-weights-plan.mjs';
import {documentSession} from './model.mjs';
import {blankProject} from './project-settings.mjs';
import {normalizedWeights,vertexWeights} from './skin-weights.mjs';

const request=weightsHelp.examples[0];

test('AI 权重 · ±120° 极限屈肘三层织物，原笔、降幅、最终防翻数字独立，重开可整笔撤销',()=>{
  const s=documentSession(elbowFixture()),before=structuredClone(s.model);
  const p=planEdits(s,request),{samples,stroke}=p.preview.weights;
  assert.deepEqual(s.model,before);
  assert.equal(samples,91);
  assert.equal(stroke.meshes,3);
  assert.equal(stroke.count,75);
  assert.ok(stroke.mean[1]>stroke.mean[0]);
  assert.equal(stroke.raw.folds,648);
  assert.equal(stroke.raw.prior,0);
  assert.ok(stroke.raw.worst.time>0&&stroke.share>0&&stroke.share<1);
  assert.equal(stroke.verified.folds,0);
  assert.equal(stroke.after.unresolved,0);
  s.dispatch(p.command);
  const reopened=documentSession(JSON.parse(JSON.stringify(s.model)));
  assert.equal(checkWeights(reopened.model,{...request.weights,fps:120}).folds,0);
  reopened.dispatch({op:'undo'});
  assert.deepEqual(reopened.model.rig,before.rig);
  reopened.dispatch({op:'redo'});
  assert.deepEqual(reopened.model.rig,s.model.rig);
});

test('AI 权重 · 笔压、原权重锁和固定端保留，拒绝时无半套改动',()=>{
  const s=documentSession(elbowFixture());
  s.dispatch({op:'skin.lock',bone:'upper',id:'woven',locked:true,vertices:[28]});
  const before=structuredClone(s.model),stroke={...request.weights.stroke,pressures:[.6,1],feather:.6};
  let sent=0;
  const trial=spec=>planWeights(s.model,spec,()=>sent++);
  assert.throws(()=>trial({stroke,strict:true}),/建议比例/);
  assert.throws(()=>trial({stroke:{...stroke,pressures:[1]}}),/笔压/);
  assert.throws(()=>trial({stroke,seam:{id:'bad',source:'woven',target:'absent'}}),/absent/);
  assert.throws(()=>trial({stroke:{...stroke,bone:'nobody'}}));
  assert.equal(sent,0);
  assert.deepEqual(s.model,before);
  s.dispatch(planEdits(s,{weights:{stroke}}).command);
  const find=model=>model.rig.skins.find(s=>s.id==='woven'),a=find(before),b=find(s.model);
  assert.deepEqual(b.weightLocks,a.weightLocks);
  for(const i of [28,...a.foldGuard.pins])
    assert.deepEqual(normalizedWeights(vertexWeights(a,i)),normalizedWeights(vertexWeights(b,i)));
});

test('AI 权重 · 密集主轴在有界窗口检查，超限时不降帧率',()=>{
  const s=documentSession(elbowFixture()),m=s.model;
  assert.throws(()=>weightTimes(m,{fps:240}),e=>e.at==='weights'&&e.hint.includes('分段'));
  assert.equal(weightTimes(m,{fps:240,from:1,to:2}).length,241);
  m.animation.tracks.bend=Array.from({length:550},(_,i)=>[i*.001,5]);
  assert.throws(()=>weightTimes(m,{fps:1}),/513/);
  assert.throws(()=>weightTimes(m,{from:1,to:3.1}),/主轴/);
});

test('AI 权重 · 新骨链、跨片试刷、补点配边、局部烘焙和严格 IK 复核同批完成',()=>{
  const model=blankProject('双层袖口',145,95);
  model.animation.duration=1;model.animation.loop=false;
  for(const [id,y,fill] of [['upper',28,'#883355'],['lower',40,'#335577']])
    model.source.svg.push(['rect',{id,x:20,y,width:100,height:12,fill}]);
  const rig={id:'arm',points:[[20,40],[70,40],[120,40]],targets:[
    {id:'upper',grid:[5,2],bounds:[20,28,100,12]},
    {id:'lower',grid:[6,2],bounds:[20,40,100,12]}],
    ik:[[0,120,40],[.5,110,52],[1,120,40]],strict:true};
  const weights={stroke:{id:'upper',bone:'arm2',mode:'smooth',path:[[65,33],[77,46]],radius:15,also:['lower']},
    seam:{id:'edge',source:'upper',target:'lower'}};
  const dynamics={bones:'arm2',count:2,bake:{id:'fixed',space:'local',layer:true}};
  const s=documentSession(model),p=planEdits(s,{rig,weights,dynamics}),dst=s.preview(p.command).model;
  const {check}=p.checkRig(dst),report=checkWeights(dst,weights);
  assert.ok(check.ok&&check.samples===61&&check.maxError<.1);
  assert.equal(p.preview.weights.seam.added,9);
  assert.ok(report.samples>p.preview.weights.samples);
  assert.equal(report.gap,0);assert.equal(report.unresolved,0);
  s.dispatch(p.command);s.dispatch({op:'undo'});
  assert.equal(s.model.rig.skins?.length??0,0);
  assert.equal(s.model.rig.sharedEdges?.length??0,0);
  assert.equal(s.model.animation.layers?.length??0,0);
});
