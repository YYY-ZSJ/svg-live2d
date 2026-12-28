// Usage: node compare.mjs first.svgrig.json beats.svgrig.json
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {evaluateFrames} from '../../capture-timeline.mjs';
import {documentSession} from '../../model.mjs';

const fps=30,substeps=8;
function load(file){
  const session=documentSession(JSON.parse(fs.readFileSync(file,'utf8')));
  const model=structuredClone(session.model);
  assert.ok([1,4].includes(model.revision));
  for(let i=0;i<model.revision;i++)session.dispatch({op:'undo'});
  assert.equal(session.model.rig.bones?.length??0,0);
  for(let i=0;i<model.revision;i++)session.dispatch({op:'redo'});
  assert.deepEqual(session.model.rig,model.rig);
  assert.deepEqual(session.model.animation,model.animation);
  return model;
}
function tracks({animation:{tracks,propertyTracks}}){
  return new Map([...Object.entries(tracks),...propertyTracks.map(r=>[r.id,r.keys])]);
}
function record(max,value,time,id){
  assert.ok(Number.isFinite(value));
  if(value>max.delta)Object.assign(max,{delta:value,time,id});
}

const [source,rebuilt]=process.argv.slice(2).map(load);
assert.equal(source.revision,rebuilt.revision);
assert.deepEqual(source.source,rebuilt.source);
assert.deepEqual(source.rig,rebuilt.rig);
assert.equal(rebuilt.animation.duration,source.animation.duration);
const old=tracks(source),current=tracks(rebuilt);
const result={tracks:current.size,keys:0,seconds:{delta:0},values:{delta:0},
  origins:{delta:0},basis:{delta:0},params:{delta:0}};
assert.deepEqual(new Set(current.keys()),new Set(old.keys()));
for(const [name,rows] of current){
  const original=old.get(name);
  assert.equal(rows.length,original.length);
  for(const [i,[t,v]] of rows.entries()){
    const [u,w]=original[i];
    assert.equal(Math.round(t*fps),Math.round(u*fps),name);
    record(result.seconds,Math.abs(t-u),t,name);
    record(result.values,Math.abs(v-w),t,name);
    result.keys++;
  }
}
const bones=source.rig.bones.map(b=>b.id);
const params=Object.keys(source.rig.parameters);
const count=Math.round(source.animation.duration*fps*substeps)+1;
const times=Array.from({length:count},(_,i)=>({time:i/(fps*substeps)}));
const reference=evaluateFrames(source,times,{bones});
for(const {time,pose,skeleton} of evaluateFrames(rebuilt,times,{bones})){
  const before=reference.next().value;
  for(const id of params)record(result.params,Math.abs(pose[id]-before.pose[id]),time,id);
  for(const id of bones){
    const m=skeleton.world.get(id),n=before.skeleton.world.get(id);
    record(result.origins,Math.hypot(m[4]-n[4],m[5]-n[5]),time,id);
    for(let j=0;j<4;j++)record(result.basis,Math.abs(m[j]-n[j]),time,id);
  }
}
Object.assign(result,{times:count,bones:bones.length,parameters:params.length});
console.log(JSON.stringify(result));
assert.equal(result.tracks,40);
assert.equal(result.keys,source.revision===1?1093:1133);
assert.ok(result.seconds.delta<=.0000005&&result.values.delta<=1e-10);
assert.ok(result.origins.delta<.05&&result.params.delta<.0001&&result.basis.delta<.001);