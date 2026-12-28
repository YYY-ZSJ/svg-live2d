import test from 'node:test';
import assert from 'node:assert/strict';
import {boneTracks} from './pose-bake.mjs';
import {restBoneFrames} from './skeleton.mjs';
import {inheritanceModes} from './skeleton-transform.mjs';
import {at} from './geometry.mjs';
import {recordingPlan} from './performance-take.mjs';

function sample(inherit,deep=false){
  const bones=[
    {id:'anchor',x:12,y:11,angle:11,scaleX:-1.35,scaleY:.72,shear:12,length:34},
    {id:'fold',parent:'anchor',x:34,y:0,angle:8,length:3},
    {id:'link',parent:'fold',x:3,y:0,angle:-4,length:2,scaleX:-.74,scaleY:1.65,shear:-17,inherit},
    {id:'tag',parent:deep?'cross':'link',x:2,y:0,angle:12,length:93},
    {id:'spare',parent:'fold',x:1,y:2,angle:0,length:300}
  ];
  if(deep)bones.push({id:'cross',parent:'link',x:1,y:-1,angle:25,scaleX:1.5,shear:19,length:2});
  const frames=[0,.04,0].map((angle,i)=>{
    const chain=bones.map(b=>b.id==='fold'?{...b,angle:b.angle+angle}:b);
    const world=Object.fromEntries(restBoneFrames(chain).world);
    delete world.spare;
    return {time:i/2,bones:world};
  });
  return {model:{rig:{bones,parameters:{}},animation:{duration:1}},frames};
}

test('跨节减键 · 同样的 0.04° 变化按八种继承方式计算，不烘焙中间骨或无关分支',()=>{
  for(const inherit of inheritanceModes){
    const {model,frames}=sample(inherit);
    const rows=boneTracks(model,frames,['tag','fold'],'local',.01);
    assert.deepEqual(rows.map(r=>r.target),['fold','tag']);
    const tip=frame=>at(frame.bones.tag,[0,93]);
    const [a,b]=frames.map(tip),distance=Math.hypot(a[0]-b[0],a[1]-b[1]);
    assert.equal(distance>.01,inherit!=='translation',inherit);
    for(const row of rows)assert.equal(row.keys.length,distance>.01?3:2,inherit);
  }
});

test('跨节减键 · 多段反向继承与不完整的实录，世界空间不依赖中间骨',()=>{
  const {model,frames}=sample('orthogonal',true),ids=['tag','fold'];
  const rows=boneTracks(model,frames,ids,'local',.01);
  assert.deepEqual(rows.map(r=>r.keys.length),[3,3]);
  delete frames[1].bones.link;
  assert.throws(()=>boneTracks(model,frames,ids,'local',.01),e=>e.frameIndex===1&&/0.5 秒缺少中间骨 link/.test(e.message));
  assert.throws(()=>recordingPlan(model,{frames,bones:ids,channels:[],space:'local'}),e=>e.at==='performance.recording.frames[1]');
  assert.deepEqual(boneTracks(model,frames,ids,'world',.01).map(r=>r.target),['fold','tag']);
});
