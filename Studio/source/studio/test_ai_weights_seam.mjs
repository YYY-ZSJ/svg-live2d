import assert from 'node:assert/strict';
import test from 'node:test';
import {planEdits} from './ai-edit.mjs';
import {checkWeights,planWeights,weightsHelp} from './ai-weights.mjs';
import {weightTimes} from './ai-weights-plan.mjs';
import {collar} from './example-collar.mjs';
import {documentSession} from './model.mjs';
import {topologyId} from './deform-track.mjs';
import {seamFixture,seamRule} from './test_modeling_seam_fixture.mjs';

const request=weightsHelp.examples[1];

test('AI 接缝 · 局部坐标不同的裙腰，无需边点序号，双向贴合消除空隙和初次翻面',()=>{
  const s=documentSession(JSON.parse(JSON.stringify(seamFixture()))),initial=structuredClone(s.model);
  const p=planEdits(s,request),{seam}=p.preview.weights;
  assert.deepEqual(s.model,initial);
  assert.equal(seam.stations,7);assert.equal(seam.added,0);
  assert.ok(seam.before.gap>18&&seam.before.at===.8);
  assert.ok(seam.radius>12&&seam.radius<13);
  assert.equal(seam.raw.folds,38);
  assert.equal(seam.after.folds,0);
  assert.equal(seam.after.gap,0);
  s.dispatch(p.command);
  const reopened=documentSession(JSON.parse(JSON.stringify(s.model))),rule=reopened.model.rig.sharedEdges[0];
  assert.equal(rule.mode,'both');
  assert.deepEqual(rule.sourceEdge,seamRule.sourceEdge);
  assert.deepEqual(rule.targetEdge,seamRule.targetEdge);
  assert.ok(rule.sourceWeights.every(n=>n===.6));
  const proof=checkWeights(reopened.model,{...request.weights,fps:120});
  assert.equal(proof.gap,0);assert.equal(proof.unresolved,0);
  reopened.dispatch({op:'undo'});
  assert.deepEqual(reopened.model.rig,initial.rig);
  reopened.dispatch({op:'redo'});
  assert.deepEqual(reopened.model.rig,s.model.rig);
});

test('AI 接缝 · 既有边保留涂权和配对，不覆盖显式半径或越过最大间隙',()=>{
  const s=documentSession(seamFixture()),{seam}=request.weights;
  let count=0;
  const trial=spec=>planWeights(s.model,spec,()=>count++);
  assert.throws(()=>trial({seam,strict:true}),e=>e.at==='weights.seam'&&e.hint.includes('radius'));
  assert.throws(()=>trial({seam:{...seam,radius:0}}),/折叠/);
  assert.throws(()=>trial({seam:{...seam,radius:30,strength:.6,maxGap:.1}}),/间隙/);
  assert.throws(()=>trial({seam:{...seam,priority:[.1,.5,.8]}}),/两端/);
  assert.equal(count,0);
  const next={...seam,seed:[-36,2],priority:[.3,.7],weight:[.8,1],minimum:.2,radius:34};
  s.dispatch(planEdits(s,{weights:{seam:next}}).command);
  const old=structuredClone(s.model.rig.sharedEdges[0]);
  assert.deepEqual([old.sourceWeights[0],old.sourceWeights.at(-1)],[.3,.7]);
  assert.ok(old.weights[3]>.8&&old.weights[3]<1);
  const saved={id:seam.id,strength:.65};
  s.dispatch(planEdits(s,{weights:{seam:saved}}).command);
  assert.deepEqual(s.model.rig.sharedEdges[0],{...old,strength:.65});
  assert.throws(()=>trial({seam:{...saved,seed:[0,0]}}),/沿用/);
});

test('AI 接缝 · 不同分段自动补点，保留动作、锁和倒放循环变形时刻',()=>{
  const s=documentSession(collar({starter:true}));
  for(const [id,edge,t] of [['neck',[27,28],.25],['stand',[0,1],.75]])
    s.dispatch({op:'skin.topology',id,action:'splitEdge',edge,t});
  s.dispatch({op:'skin.lock',id:'neck',bone:'throat',locked:true,vertices:[27]});
  for(const [i,skin] of s.model.rig.skins.entries()){
    const keys=[[.413,skin.mesh.vertices.map(([x,y])=>[x*.002,y*.001])]];
    s.dispatch({op:'property-set',id:'adjust',clip:i?'listen':undefined,
      value:{kind:'deform',target:skin.id,channel:'offsets',topology:topologyId(skin),keys}});
  }
  s.dispatch({op:'motion-layer',id:'play',clip:'listen',rate:-1.5,offset:1.5,start:0,end:4,loop:true});
  const times=weightTimes(s.model,{fps:6});
  for(const i of [0,1,2]){
    const key=(1.5-.413+2*i)/1.5;
    assert.equal(times.filter(t=>Math.abs(t-key)<1e-5).length,3);
    assert.ok(times.some(t=>Math.abs(t-key)<1e-12));
  }
  const old=structuredClone(s.model),weights={seam:{id:'auto',source:'neck',target:'stand',priority:[.3,.7]}};
  const plan=planEdits(s,{weights});
  assert.equal(plan.preview.weights.seam.added,2);
  assert.equal(plan.preview.weights.seam.stations,11);
  s.dispatch(plan.command);
  const {rig,animation}=s.model;
  assert.ok(rig.skins[0].weightLocks.throat.includes(27));
  for(const [i,skin] of rig.skins.entries()){
    const owner=i?animation.clips.find(c=>c.id==='listen'):animation;
    const track=owner.propertyTracks.find(t=>t.id==='adjust');
    assert.equal(track.topology,topologyId(skin));
    assert.equal(skin.mesh.refinements.length,2);
    assert.equal(track.keys[0][1].length,38);
  }
  assert.equal(checkWeights(s.model,weights).gap,0);
  s.dispatch({op:'undo'});
  assert.deepEqual(s.model.rig,old.rig);assert.deepEqual(s.model.animation,old.animation);
});

test('AI 接缝 · 局部材料笔刷跨过中间点，分别调整主导权、邻域、贴合及最低保留',()=>{
  const s=documentSession(seamFixture());
  function paint(brush,first={}){
    const seam={id:'waist',...first,brush};
    const p=planEdits(s,{weights:{seam}});
    s.dispatch(p.command);
    return p.preview.weights.seam;
  }
  const start={source:'bodice',target:'skirt',radius:34};
  const a=paint({field:'priority',path:[[-36,2],[-12,1]],radius:7,value:1},start);
  assert.equal(a.brush.count,3);
  const b=paint({field:'influence',path:[[-36,-11],[0,-11]],radius:4,value:0});
  assert.equal(b.brush.count,4);
  const c=paint({side:'target',field:'weight',path:[[0,4]],radius:5,value:.8});
  assert.equal(c.brush.count,1);
  assert.ok(c.after.gap>1&&c.after.residual<1e-6);
  paint({field:'minimum',path:[[-36,2]],radius:6,value:.2});
  const rule=s.model.rig.sharedEdges[0];
  assert.deepEqual(rule.sourceWeights,[1,.6789,1,.5,.5,.5,.5]);
  assert.deepEqual(rule.sourceInfluence.slice(7,11),[0,0,0,0]);
  assert.equal(rule.minimums[0],.2);
  assert.equal(rule.targetWeights,undefined);
  assert.throws(()=>paint({field:'weight',path:[[999,999]],radius:4,value:0}),/笔刷未改变/);
});
