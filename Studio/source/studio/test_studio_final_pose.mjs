import test from 'node:test';
import assert from 'node:assert/strict';
import {documentSession} from './model.mjs';
import {modelingFixture} from './test_modeling_fixture.mjs';
import {cape} from './example-cape.mjs';
import {createInstance,loadModel} from './web-runtime.mjs';
import {captureTimeline} from './capture-timeline.mjs';
import {boneDeviation} from './pose-bake.mjs';
import {sampleFinal} from './final-pose.mjs';

function errors(m,original,actual){
  let max=0;
  for(let i=0;i<original.length;i++)for(const b of m.rig.bones){
    max=Math.max(max,boneDeviation(actual[i].bones[b.id],original[i].bones[b.id],b.length));
  }
  return max;
}

for(const space of ['local','world'])test('A08 · 十秒三段披风约束后 '+space+' 烘焙、停用驱动、编辑单键和回退',()=>{
  const m=cape(),s=documentSession(m),old=structuredClone(m);
  const bones=m.rig.bones.map(b=>b.id),channels=['cloth3'],id='baked',tolerance=.04;
  const source=captureTimeline(m,{bones});
  s.dispatch({op:'motion-bake',id,bones,channels,space,tolerance});
  const clip=m.animation.clips.at(-1);
  assert.equal(clip.propertyTracks.length,bones.length);
  const saved=clip.propertyTracks.reduce((n,r)=>n+r.keys.length,0);
  assert.ok(saved<301*bones.length);
  s.dispatch({op:'motion-layer',id:'take',clip:id});
  const edited=JSON.parse(JSON.stringify(m));
  edited.rig.constraints=[];edited.rig.pendulums=[];
  edited.rig.outfits[0].constraints=[];edited.rig.outfits[0].pendulums=[];
  for(const b of edited.rig.bones)delete b.drivers;
  edited.animation.propertyTracks=[];edited.animation.tracks={};
  documentSession(edited);
  const final=captureTimeline(edited,{bones});
  const worst=errors(m,source,final);
  const param=Math.max(...final.map((f,i)=>Math.abs(f.pose.cloth3-source[i].pose.cloth3)));
  console.log({space,samples:source.length,original:301*bones.length,saved,worst,param});
  assert.ok(worst<=tolerance+1e-7);assert.ok(param<=tolerance+1e-7);
  const row=clip.propertyTracks.find(r=>r.target==='cloth3');
  const value=[...row.keys[0][1]];value[space==='world'?4:0]+=5;
  s.dispatch({op:'property-key',id:row.id,clip:id,time:0,value});
  const [frame]=captureTimeline(m,{bones,to:.05});
  assert.ok(boneDeviation(frame.bones.cloth3,source[0].bones.cloth3,32)>4);
  for(let i=0;i<3;i++)s.dispatch({op:'undo'});
  assert.deepEqual(old.rig,m.rig);assert.deepEqual(old.animation,m.animation);
});

test('A08 · SDK 录制同时保留 IK、独立惯性与实时输入，覆盖时不二次驱动',()=>{
  const m=modelingFixture(),s=documentSession(m);
  s.dispatch({op:'constraint.set',value:{id:'aim',type:'ik',bones:['upper','lower'],target:[95,70],mix:.8}});
  s.dispatch({op:'physics-set',id:'glint',target:'ring',driver:'turn',root:[0,0]});
  const a=createInstance(loadModel(m));
  a.record(true,{bones:true,springs:true});
  for(let i=0;i<=90;i++){
    a.input('control',{turn:Math.cos(i/20)*18,bend:50});
    a.update(i?1/30:0);
  }
  a.update(0);
  const frames=a.record(false);a.dispose();
  assert.equal(frames.length,91);
  const id='arm',bones=['upper','lower'],springs=['glint'];
  s.dispatch({op:'motion-bake',id,frames,springs,bones,channels:['turn'],tolerance:.02});
  s.dispatch({op:'motion-layer',id:'go',clip:id,rate:m.animation.clips[0].duration/3});
  m.rig.physics[0].gain=8;
  const replay=captureTimeline(m,{springs,bones});
  assert.ok(errors(m,frames,replay)<.020001);
  assert.ok(Math.max(...frames.map((f,i)=>Math.abs(f.physics.glint-replay[i].physics.glint)))<.020001);
});

test('A08 · 半圈插值不坍缩，坏矩阵与缺帧不能写入工程',()=>{
  const key=[1,0,0,1,0,0],v=sampleFinal([[0,key],[1,[-1,0,0,-1,20,10]]],'world',.5);
  assert.ok(Math.abs(v[0]*v[3]-v[1]*v[2]-1)<1e-8);
  const m=modelingFixture(),s=documentSession(m);
  assert.throws(()=>s.dispatch({op:'motion-bake',id:'broken',bones:['upper'],frames:[{time:0},{time:1}]}),/骨矩阵/);
  assert.throws(()=>s.dispatch({op:'property-set',id:'x',value:{kind:'final',channel:'world',target:'lower',keys:[[0,key],[1,[0,0,0,1,0,0]]]}}),/奇异/);
  assert.equal(m.revision,0);
});
