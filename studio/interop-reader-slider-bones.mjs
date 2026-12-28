// Optional local 4.2 reader. No third-party code or files are shipped.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {dial,dialSpec,loopedDial,openDial} from './test_interop_slider_fixture.mjs';
import {grip} from './example-grip.mjs';
import {evaluateFrames} from './capture-timeline.mjs';
import {boneDeviation} from './pose-bake.mjs';
import {neighbor32} from './interop-spine-tracks.mjs';
import {exportMixedSpine} from './interop-asset-spine-bake.mjs';
import {exportFormat} from './interop.mjs';

const core=vm.runInNewContext(fs.readFileSync(process.argv[2],'utf8')+'\nspine;',{console,performance});

function reader(data,events){
  const result=new core.SkeletonJson({}).readSkeletonData(JSON.parse(JSON.stringify(data)));
  const actor=new core.Skeleton(result),motion=result.findAnimation('take'),hits=[];
  motion.apply(actor,-1,motion.duration,false,hits,1,core.MixBlend.replace,core.MixDirection.mixIn);
  if(events)assert.deepEqual(Array.from(hits,h=>[h.time,h.data.name]),events.map(e=>[e.time,e.name]));
  return time=>{
    actor.setToSetupPose();
    motion.apply(actor,-1,time,false,[],1,core.MixBlend.replace,core.MixDirection.mixIn);
    actor.updateWorldTransform(core.Physics?.update);
    return new Map(Array.from(actor.bones,b=>[b.data.name,[b.a,-b.c,-b.b,b.d,b.worldX,-b.worldY]]));
  };
}

function compare(model,spec,targets){
  const direct=exportFormat(model,'spine-4.2',{animation:'take'}).data;
  const {data,report}=exportMixedSpine(model,spec),{take}=data.animations;
  const back=openDial(data),copy=exportFormat(back.model,'spine-4.2').data;
  const sources={direct:reader(direct),output:reader(data,take.events),round:reader(copy,take.events)};
  const {duration}=model.animation;
  const points=new Set(Array.from({length:Math.floor(duration*960)+1},(_,i)=>Math.fround(i/960)));
  for(const id of targets)for(const keys of Object.values(take.bones[id]))
    for(const {time} of keys)for(const d of [-1,0,1]){
      const t=neighbor32(time,d);
      if(t>=0&&t<=duration)points.add(t);
    }
  const samples=[...points].sort((a,b)=>a-b).map(time=>({time}));
  const stats={samples:samples.length,matrices:0,direct:0,output:0,round:0,other:0};
  for(const {skeleton,time} of evaluateFrames(model,samples,{bones:targets})){
    for(const [mode,read] of Object.entries(sources)){
      const actual=read(time);
      for(const {id,length} of model.rig.bones){
        const delta=boneDeviation(actual.get(id),skeleton.world.get(id),length);
        if(targets.includes(id))stats[mode]=Math.max(stats[mode],delta);
        else if(mode!=='direct')stats.other=Math.max(stats.other,delta);
        stats.matrices++;
      }
    }
  }
  assert.ok(stats.direct>1&&stats.output<.01&&stats.round<.01&&stats.other<.001,JSON.stringify(stats));
  return {stats,bake:report.bake,losses:back.report.losses};
}

const bones=['wrist','power'];
const master=compare(dial().model,dialSpec,['hand']);
const looped=compare(loopedDial().model,dialSpec,['hand','wrist']);
const guard=compare(grip(),{animation:'take',bake:{bones}},bones);
console.log(JSON.stringify({master,looped,guard},null,2));
