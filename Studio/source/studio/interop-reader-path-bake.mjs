// Optional cross-check with a trusted local 4.2 reader. No SDK is bundled.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {belt} from './test_interop_arm_fixture.mjs';
import {fixture,weightedPath} from './test_interop_path_fixture.mjs';
import {evaluateFrames} from './capture-timeline.mjs';
import {bearing,shortest} from './skeleton-transform.mjs';
import {restBoneFrames} from './skeleton.mjs';
import {propertySampler} from './property-sampler.mjs';
import {boneDeviation} from './pose-bake.mjs';
import {crossing} from './bake-grid.mjs';
import {neighbor32} from './interop-spine-tracks.mjs';
import {exportMixedSpine} from './interop-asset-spine-bake.mjs';
import {exportFormat,prepareImport} from './interop.mjs';
import {blankProject} from './project-settings.mjs';
import {documentSession} from './model.mjs';

const core=vm.runInNewContext(fs.readFileSync(process.argv[2],'utf8')+'\nspine;',{console,performance});
const model=belt(true),rule=model.rig.constraints[0],{bones}=rule;
const {data,report}=exportMixedSpine(model,{animation:'take',bake:{bones,snapSteps:true}});
const copy=blankProject('rail',320,216);
documentSession(copy).dispatch(prepareImport(copy,'spine-4.2',data,{animation:'take',origin:[160,108]}).command);

function reader(raw,name){
  const loader={newPathAttachment:(_,id)=>new core.PathAttachment(id)};
  const result=new core.SkeletonJson(loader).readSkeletonData(JSON.parse(JSON.stringify(raw)));
  const actor=new core.Skeleton(result),motion=result.findAnimation(name);
  return time=>{
    actor.setToSetupPose();
    motion.apply(actor,-1,time,false,[],1,core.MixBlend.replace,core.MixDirection.mixIn);
    actor.updateWorldTransform(core.Physics?.update);
    return new Map(Array.from(actor.bones,b=>[b.data.name,[b.a,-b.c,-b.b,b.d,b.worldX+160,108-b.worldY]]));
  };
}

const source=reader(weightedPath(fixture()),'slide'),output=reader(data,'take'),round=reader(exportFormat(copy,'spine-4.2').data,'take');
const setup=restBoneFrames(model.rig.bones).world,props=propertySampler(model);
const pose=time=>evaluateFrames(model,[{time}],{bones}).next().value.skeleton;

function locate(id,start,end){
  const old=m=>Math.sign(bearing(m.get(id)))===Math.sign(bearing(setup.get(id)));
  const nativeAt=crossing(start,end,t=>old(pose(t).world)),readerAt=crossing(start,end,t=>old(source(t)));
  const tick=Math.fround(nativeAt),after=tick>=nativeAt?tick:neighbor32(tick,1),before=neighbor32(after,-1);
  assert.ok(before<readerAt&&readerAt<=after);
  const from=bearing(setup.get(id));
  function inspect(t){
    const s=pose(t),guide=s.paths[rule.id],goal=guide.targets.find(row=>row.id===id);
    const turn=shortest(goal.angle-from),weight=props(t).constraints[rule.id].rotateMix;
    const angle=bearing(s.world.get(id));
    assert.ok(Math.abs(shortest(angle-from-turn*weight))<1e-7);
    return {time:t,origin:s.world.get(id).slice(-2),length:guide.length,chord:Math.hypot(...goal.span),
      target:goal.angle,turn,weight,angle,source:bearing(source(t).get(id)),output:bearing(output(t).get(id))};
  }
  const a=inspect(before),b=inspect(after);
  assert.ok(Math.abs(a.turn-b.turn)>359&&Math.abs(a.target-b.target)<.001&&Math.abs(a.length-b.length)<.001);
  assert.ok(Math.min(a.chord,b.chord)>20);
  return {id,from,nativeAt,readerAt,before:a,after:b};
}
const cuts=[locate('a',.795,.796),locate('c',.744,.746)];

function times(){
  const points=new Set(Array.from({length:961},(_,i)=>i/960));
  for(const id of bones)for(const keys of Object.values(data.animations.take.bones[id]))
    for(const {time} of keys)for(const d of [-1,0,1]){
      const t=neighbor32(time,d);
      if(t>=0&&t<=1)points.add(t);
    }
  for(const cut of cuts)for(let i=-32;i<=32;i++)points.add(neighbor32(cut.after.time,i));
  return [...points].sort((a,b)=>a-b).map(time=>({time}));
}
const checks=times(),stats={samples:checks.length,matrices:0,source:0,output:0,round:0,other:0};
for(const {skeleton,time} of evaluateFrames(model,checks,{bones})){
  for(const [mode,read] of Object.entries({source,output,round})){
    const world=read(time);
    for(const {id,length} of model.rig.bones){
      const delta=boneDeviation(world.get(id),skeleton.world.get(id),length);
      stats[mode]=Math.max(stats[mode],delta);
      if(!bones.includes(id))stats.other=Math.max(stats.other,delta);
      stats.matrices++;
    }
  }
}
assert.ok(stats.source<.001&&stats.output<.01&&stats.round<.01&&stats.other<.001,JSON.stringify(stats));
console.log(JSON.stringify({stats,cuts,bake:report.bake},null,2));
