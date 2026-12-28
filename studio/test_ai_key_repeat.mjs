import assert from 'node:assert/strict';
import test from 'node:test';
import {documentSession} from './model.mjs';
import {modelingFixture} from './test_modeling_fixture.mjs';
import {prepareEdit} from './ai-task.mjs';
import {keyPatterns} from './ai-key-patterns.mjs';

const start=()=>documentSession(modelingFixture());
const step={bones:['upper'],every:8,to:22,add:{dx:18.8},digits:1};
const first={times:[0,4,8,22,25],dx:[0,5.4,20,51,56],dy:[0,3,null,6,0]};

test('横移按首轮逐次累加，手写例外不污染下轮，半轮急停后接原曲线',()=>{
  const s=start(),before=structuredClone(s.model.animation);
  const lower={dx:{copy:'upper',gain:-1,delay:2,lockStart:true},dy:{copy:'upper',drop:[8]}};
  const request={keys:{fps:30,curve:'pchip',bones:{lower,upper:first},repeat:[step]}};
  const original=structuredClone(request),plan=prepareEdit(s,request);
  const expanded={times:[0,4,8,12,16,20,22,25],dx:[0,5.4,20,24.2,37.6,43,51,56],dy:[0,3,0,3,0,3,6,0]};
  const explicit=prepareEdit(s,{keys:{fps:30,curve:'pchip',bones:{lower,upper:expanded}}});
  assert.deepEqual(request,original);
  assert.deepEqual(plan.draft.model.animation,explicit.draft.model.animation);
  assert.deepEqual(plan.times,explicit.times);
  assert.deepEqual(s.model.animation,before);
  s.dispatch(plan.command);
  const reopened=documentSession(JSON.parse(JSON.stringify(s.model)));
  const patch=prepareEdit(reopened,{keys:{fps:30,snap:0,bones:{upper:{dx:[[12,22]]}}}});
  assert.equal(patch.draft.model.animation.propertyTracks.find(t=>t.id==='upper.x').keys[3][1],47);
  reopened.dispatch({op:'undo'});assert.deepEqual(reopened.model.animation,before);
  reopened.dispatch({op:'redo'});assert.deepEqual(reopened.model.animation,explicit.draft.model.animation);
});

test('多骨错相和首尾相接，保留分数帧率、手写插值与间歇列',()=>{
  const keys={fps:'30000/1001',bones:{
    upper:{angle:[[0,-2,'step'],[4,3],[13,5],[16,-4,'linear'],[18,0],[24,3]]},
    lower:{angle:[[2,1],[6,-3]],x:[[25,42]]}},
    repeat:[{bones:['upper','lower'],every:8,to:16},{bones:['upper'],from:16,every:4,to:24}]};
  const plan=prepareEdit(start(),{keys}),tracks=plan.draft.model.animation.propertyTracks;
  const frames=id=>tracks.find(t=>t.id===id).keys.map(([t,...row])=>[Math.round(t*30000/1001),...row]);
  assert.deepEqual(frames('upper.angle'),[[0,-2,'step'],[4,3],[8,-2,'step'],[12,3],[13,5],[16,-4,'linear'],[18,0],[20,-4,'linear'],[22,0],[24,3]]);
  assert.deepEqual(frames('lower.angle'),[[2,1],[6,-3],[10,1],[14,-3]]);
  assert.deepEqual(frames('lower.x'),[[25,42]]);
});

test('参数共用表和复制例外都在插值前展开，首帧只设一次',()=>{
  const s=start(),timeline={reset:true,duration:3};
  const spec={fps:30,firstPose:true,curve:'pchip',params:{bend:{copy:'turn',gain:-1,set:[[10,15]]}}};
  const plan=prepareEdit(s,{timeline,keys:{...spec,times:[0,5,10],columns:{turn:[3,7,12]},
    repeat:[{params:['turn'],every:10,to:21,add:{turn:2}}]}});
  const explicit=prepareEdit(s,{timeline,keys:{...spec,times:[0,5,10,15,20],columns:{turn:[3,7,12,9,7]}}});
  assert.deepEqual(plan.draft.model.animation,explicit.draft.model.animation);
  assert.equal(plan.draft.model.pose.turn,3);
  assert.equal(plan.draft.model.pose.bend,-3);
});

test('超长、空转、歧义和错配请求在写入前准确定位',()=>{
  const s=start(),original=structuredClone(s.model);
  const base={fps:30,bones:{upper:first,lower:{dy:{copy:'upper'}}}};
  for(const [change,field] of [
    [{fps:undefined,repeat:[step]},'repeat'],[{repeat:[]},'repeat'],
    [{repeat:[step,step]},'repeat[1].bones[0]'],[{repeat:[{...step,params:['turn']}]},'repeat[0]'],
    [{repeat:[{...step,bones:['lower']}]},'repeat[0].bones[0]'],
    [{repeat:[{...step,add:{x:1}}]},'repeat[0].add.x'],[{repeat:[{...step,digits:13}]},'repeat[0].digits'],
    [{repeat:[{...step,from:26,to:48}]},'repeat[0].bones[0]'],
    ...[0,-1,8,3.5,Number.MAX_SAFE_INTEGER].map(to=>[{repeat:[{...step,to}]},'repeat[0]'])
  ]){
    assert.throws(()=>prepareEdit(s,{keys:{...base,...change}}),e=>e.at==='keys.'+field);
    assert.deepEqual(s.model,original);
  }
  const invalid=rows=>keyPatterns({fps:30,bones:{upper:{dx:rows}},repeat:[step]});
  for(const rows of [[[1,3],[1,4]],[[0,1],[.6,3]],[[0,1],[2,'bad']]])
    assert.throws(()=>invalid(rows),{at:'keys.bones.upper.dx[1]'});
});