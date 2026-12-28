import test from 'node:test';
import assert from 'node:assert/strict';
import {documentSession} from './model.mjs';
import {prepareEdit} from './ai-task.mjs';
import {grip} from './example-grip.mjs';

function prior(){
  const s=documentSession(JSON.parse(JSON.stringify(grip())));
  s.dispatch({op:'batch',commands:[
    {op:'motion-layer',id:'earlier',clip:'draw',start:1,end:2.6},
    {op:'motion-event',id:'flash',time:3.15},
    {op:'material-set',owner:'master',id:'fade',value:{target:s.model.rig.skins[0].target,keys:[{at:2,alpha:.5}]}}
  ]});
  return s;
}

test('已有巡卫角色一批开新主轴，保留片段、滑块和绑定，重开后单次撤销恢复所有关联轨',()=>{
  const s=prior(),before=structuredClone(s.model);
  const {draft,result,command}=prepareEdit(s,{
    timeline:{reset:true,duration:1,loop:false},
    keys:{params:{bias:[[0,0],[.5,.75],[1,0]]}},
    cues:[{id:'step',at:.2,in:.1,out:.1,values:{bias:.55}}],
    expect:[{at:.5,values:{bias:.75}}]
  });
  assert.deepEqual(s.model,before);
  assert.equal(command.commands[0].op,'motion-settings');
  assert.deepEqual(result.timeline,{duration:1,loop:false,cleared:{rows:5,keys:12,layers:1}});
  const after=draft.model;
  assert.deepEqual(after.rig,before.rig);
  assert.deepEqual(after.animation.clips.slice(0,3),before.animation.clips);
  assert.deepEqual(after.animation.layers.map(l=>l.id),['step']);
  assert.equal(after.animation.tracks.bias.length,3);
  for(const name of ['events','materials','propertyTracks'])assert.equal(after.animation[name],undefined);
  const restored=documentSession(JSON.parse(JSON.stringify(after)));
  restored.dispatch({op:'undo'});
  assert.equal(JSON.stringify(restored.model.animation),JSON.stringify(before.animation));
  restored.dispatch({op:'redo'});
  assert.equal(JSON.stringify(restored.model.animation),JSON.stringify(after.animation));
});

test('普通改时长保留轨和图层，隐式重置、无效时长和后序错误均不会部分写入',()=>{
  const s=prior(),before=structuredClone(s.model);
  const run=request=>prepareEdit(s,request);
  for(const timeline of [{duration:1},{reset:false,duration:1},{reset:1},{reset:true,duration:-1},{reset:true,loop:1},{new:true},{}])
    assert.throws(()=>run({timeline}));
  assert.throws(()=>run({timeline:{reset:true,duration:1},keys:{params:{bias:[[1.2,.5]]}}}));
  assert.deepEqual(s.model,before);
  const {draft,result}=run({timeline:{duration:6,loop:false}});
  assert.deepEqual(result.timeline,{duration:6,loop:false});
  assert.deepEqual(draft.model.animation,{...before.animation,duration:6,loop:false});
});
