import test from 'node:test';
import assert from 'node:assert/strict';
import {modelingFixture} from './test_modeling_fixture.mjs';
import {documentSession} from './model.mjs';
import {prepareEdit} from './ai-task.mjs';

const session=()=>documentSession(modelingFixture());
const curve=[.2,.1,.8,1];

test('shared times and delayed tracks expand to the same editable motion and opening pose',()=>{
  const s=session(),original=structuredClone(s.model);
  const timeline={reset:true,duration:3};
  const keys={firstPose:true,times:[0,1,2,3],columns:{turn:[1,27,-3,1],smile:[.1,null,.8,.1]},
    params:{bend:{copy:'turn',delay:.2,lockEnds:true,center:1,gain:.5,set:[[2.2,12]]}}};
  const request={timeline,keys};
  const untouched=structuredClone(request);
  const trial=prepareEdit(s,request);
  const explicit=prepareEdit(s,{timeline,values:{bend:1,turn:1,smile:.1},keys:{params:{
    bend:[[0,1],[1.2,14],[2.2,12],[3,1]],
    turn:[[0,1],[1,27],[2,-3],[3,1]],
    smile:[[0,.1],[2,.8],[3,.1]]
  }}});
  assert.deepEqual(trial.command,explicit.command);
  assert.deepEqual(trial.times,explicit.times);
  assert.deepEqual(trial.draft.model.animation,explicit.draft.model.animation);
  assert.deepEqual(trial.draft.model.pose,explicit.draft.model.pose);
  assert.deepEqual(request,untouched);assert.deepEqual(s.model,original);
  const saved=documentSession(JSON.parse(JSON.stringify(trial.draft.model)));
  saved.dispatch({op:'undo'});
  assert.deepEqual(saved.model.pose,original.pose);
  assert.deepEqual(saved.model.animation,original.animation);
});

test('copy preserves outgoing curves, supports negative gain, and only rounds on request',()=>{
  const s=session();
  const spec={params:{
    bend:[[0,0],[.61,5.03,curve],[1.38,-10],[3,0]],
    turn:{copy:'bend',delay:.047,gain:-.888,digits:3,lockEnds:true,set:[[.657,-4]]}
  }};
  const run=prepareEdit(s,{keys:spec});
  const rows=run.draft.model.animation.tracks.turn;
  assert.deepEqual(rows.find(k=>k[0]===.657),[.657,-4,curve]);
  assert.deepEqual(rows.find(k=>k[0]===1.427),[1.427,8.88]);
  assert.deepEqual(rows.find(k=>k[0]===1.5),[1.5,28]);
  const delay={params:{turn:[[.4,2]],bend:{copy:'turn',delay:.1}}};
  assert.deepEqual(prepareEdit(s,{keys:delay}).draft.model.animation.tracks.bend[1],[.5,2]);
});

test('bad patterns do not consume existing keys, silently reorder locked ends or override a manual pose',()=>{
  const s=session(),source=structuredClone(s.model);
  const opts={times:[0,1],columns:{bend:[0,1]}};
  const copy=extra=>({...opts,params:{turn:{copy:'bend',...extra}}});
  for(const keys of [
    {times:[0,1]}, {columns:{bend:[0]}}, {...opts,times:[0,0]},
    {...opts,columns:{bend:[true,2]}}, {...opts,columns:{bend:[null,null]}},
    {...opts,params:{bend:[[0,1]]}}, {...opts,params:{bend:{copy:'other'}}},
    {params:{turn:{copy:'bend'}}}, {params:{turn:{copy:'bend'},bend:{copy:'turn'}}},
    {params:{turn:[[1,2]]},firstPose:true},{...opts,firstPose:true,clip:'x'},
    copy({set:[[2,3]]}),copy({set:[[0,1],[0,2]]}),copy({digits:30}),copy({magnitude:3}),
    {times:[0,1,2],columns:{bend:[0,3,0]},params:{turn:{copy:'bend',lockEnds:true,delay:1.1}}}
  ])assert.throws(()=>prepareEdit(s,{keys}),undefined,JSON.stringify(keys));
  assert.throws(()=>prepareEdit(s,{keys:{...opts,firstPose:true},values:{bend:2}}),/重复/);
  assert.deepEqual(s.model,source);
});

test('空骨组、错通道、错列和无效偏移不得暗中丢弃，试算不留下任何键',()=>{
  const s=session(),source=structuredClone(s.model);
  for(const bones of [null,[],{},{upper:{}},{upper:[]},{missing:{x:[[0,1]]}},{upper:{height:[[0,1]]}},
    {upper:{dx:[[0,'4']]}},{upper:{dAngle:[]}},{upper:{dy:[[0,2],[0,3]]}}])
    assert.throws(()=>prepareEdit(s,{keys:{bones}}),undefined,JSON.stringify(bones));
  for(const dx of [[0],[0,false],[null,null],[[0,1],[1,3]],[0,[1,2]]])
    assert.throws(()=>prepareEdit(s,{keys:{times:[0,1],bones:{upper:{dx}}}}));
  assert.deepEqual(s.model,source);
});
