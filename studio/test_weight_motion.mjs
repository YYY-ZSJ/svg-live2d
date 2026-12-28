import test from 'node:test';
import assert from 'node:assert/strict';
import {areaLimit,blendStroke,compareStroke,motionLimit} from './weight-motion-limit.mjs';
import {motionTimes} from './mesh-motion-samples.mjs';
import {documentSession} from './model.mjs';
import {elbowFixture} from './test_elbow_fixture.mjs';
import {brushEdits} from './weight-stroke.mjs';

test('A06 · 端点面积相同仍以中途首次跌破的比例为上限',()=>{
  // Swapping the signs of both axes yields (1-2t)^2, with a zero at t=1/2.
  assert.ok(Math.abs(areaLimit(4,-4,.75)-.25)<1e-8);
  assert.equal(areaLimit(4,-4,1),1);
  assert.equal(areaLimit(4,-4,.75,.1),.1);
  assert.equal(areaLimit(1,-1,0),0);
  assert.ok(Math.abs(areaLimit(0,-.8,.4)-.5)<1e-8);
  assert.equal(areaLimit(0,2,0),1);
});

test('A06 · 统一平移不受限，保留最差时刻与原本存在的翻面',()=>{
  const points=[[0,0],[1,0],[0,2]],skin={id:'cloth',mesh:{vertices:points,triangles:[[0,1,2]]}};
  const stats=motionLimit(),up=points.map(([x,y])=>[x-20,y+10]);
  compareStroke(stats,skin,points,up,1);
  assert.equal(stats.share,1);
  const folded=[[0,0],[1,0],[0,-2]];
  compareStroke(stats,skin,points,folded,2);
  assert.ok(Math.abs(stats.share-.15)<1e-8);
  assert.deepEqual(stats.worst,{id:'cloth',time:2,face:0,cause:'边向量'});
  compareStroke(stats,skin,folded,folded,3);
  assert.equal(stats.folds,2);
  assert.equal(stats.priorFolds,1);
  assert.equal(stats.worst.time,2);
  compareStroke(stats,skin,folded,[[0,0],[1,0],[0,-3]],4);
  assert.equal(stats.share,0);
  assert.equal(stats.worst.time,4);
});

test('A06 · 原有面积下限比默认压缩上限严格时以原网格为准',()=>{
  const p=[[0,0],[1,0],[0,1]],before=[[0,0],[.5,0],[0,1]];
  const skin={id:'a',mesh:{vertices:p,triangles:[[0,1,2]]},foldGuard:{minRatio:.49}};
  const report=motionLimit();
  compareStroke(report,skin,before,[[0,0],[.4,0],[0,1]],.14);
  assert.ok(Math.abs(report.share-.1)<1e-8);
  assert.equal(report.worst.cause,'面积');
});

test('A06 · 饱和后插值，未改行原样保留，锁定份额不动',()=>{
  const model=elbowFixture(),session=documentSession(model);
  const cmd={op:'skin.brush',mode:'add',radius:1,path:[[50.5,0]],weight:1,id:'woven',bone:'upper'};
  const old=model.rig.skins.find(s=>s.id===cmd.id),i=27;
  const full=brushEdits(model,cmd,[]).commands[0].value;
  assert.equal(full.vertexWeights[i].upper,1);
  const actual=blendStroke(old,full,.5);
  assert.equal(actual.vertexWeights[0],old.vertexWeights[0]);
  assert.equal(actual.vertexWeights[i].lower,old.vertexWeights[i].lower/2);
  session.dispatch({op:'skin.set',value:actual});
  assert.throws(()=>blendStroke(old,full,0),/比例/);
});

test('A06 · 在帧与帧之间的关键点、图层边界和非整帧终点也会检查',()=>{
  const a={duration:.23,tracks:{x:[[0,0],[.06,1],[.2,1]]},
    propertyTracks:[{kind:'bone',target:'arm',id:'elbow',keys:[{time:.19,value:1}]}],
    layers:[{enabled:true,start:.08,end:.21}]};
  assert.deepEqual([...motionTimes(a,10)],[0,.06,.08,.1,.19,.2,.21,.23]);
  assert.throws(()=>[...motionTimes(a,Infinity)],/帧率/);
});
