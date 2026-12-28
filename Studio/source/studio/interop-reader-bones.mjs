// Run only with a trusted local 4.2 reader. No third-party code is distributed.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {evaluateFrames} from './capture-timeline.mjs';
import {armScene,armSpec,openArm,armFrames,directArm,tail,follower,wideScale,belt} from './test_interop_arm_fixture.mjs';
import {fired} from './test_interop_event_fixture.mjs';
import {exportMixedSpine} from './interop-asset-spine-bake.mjs';
import {exportFormat} from './interop.mjs';
import {neighbor32} from './interop-spine-tracks.mjs';
import {boneDeviation} from './pose-bake.mjs';

const core=vm.runInNewContext(fs.readFileSync(process.argv[2],'utf8')+'\nspine;',{console,performance});
const loader={newMeshAttachment:(_,id,path)=>new core.MeshAttachment(id,path),newPathAttachment:(_,name)=>new core.PathAttachment(name)};
const {model}=armScene(),events=fired(model),[ox,oy]=model.interop['spine-4.2'].origin;
const {data,report}=exportMixedSpine(model,armSpec),old=directArm(model);
const round=openArm(data).model,edited=exportFormat(round,'spine-4.2').data;
const doubled=structuredClone(data);delete doubled.animations.take.ik;

function probes(){
  const points=new Set(Array.from({length:721},(_,i)=>i/240));
  const {bones,events}=data.animations.take;
  for(const {time} of [...events,...Object.values(bones.arm).flat()])if(time>0&&time<3)
    for(const d of [-1,0,1])points.add(neighbor32(time,d));
  return [...points].sort((a,b)=>a-b);
}
const source=armFrames(model,probes());

function checkFrame(s,expected,stats){
  for(const b of s.bones){
    const world=[b.a,-b.c,-b.b,b.d,b.worldX+ox,oy-b.worldY],id=b.data.name;
    const prior=expected.world[id];
    const diff=Math.max(...world.map((u,i)=>Math.abs(u-prior[i])));
    if(id!=='arm')stats.untouched=Math.max(stats.untouched,diff);
    stats.matrix=Math.max(stats.matrix,diff);
    stats.axes=Math.max(stats.axes,boneDeviation(prior,world,b.data.length));
    stats.matrices++;
  }
  const slot=s.findSlot('sleeve'),mesh=slot.getAttachment(),actual=[];
  mesh.computeWorldVertices(slot,0,mesh.worldVerticesLength,actual,0,2);
  const vertices=expected.vertices[mesh.path];
  assert.equal(vertices.length*2,actual.length);
  for(const [i,[x,y]] of vertices.entries()){
    const delta=Math.hypot(actual[2*i]+ox-x,oy-actual[2*i+1]-y);
    if(delta>stats.mesh)Object.assign(stats,{mesh:delta,worst:expected.time,path:mesh.path});
    stats.vertices++;
  }
}

function verify(json,baseline=false,seek=false){
  const parsed=new core.SkeletonJson(loader).readSkeletonData(JSON.parse(JSON.stringify(json)));
  const motion=parsed.findAnimation('take'),s=new core.Skeleton(parsed);
  assert.equal(motion.duration,3);
  const stats={frames:0,matrices:0,vertices:0,events:0,matrix:0,untouched:0,axes:0,mesh:0};
  for(const {name} of json.skins){
    s.setSkinByName(name);s.setToSetupPose();
    let last=-1;
    for(const frame of source){
      if(seek)s.setToSetupPose();
      const hits=[];
      motion.apply(s,last,frame.time,false,hits,1,core.MixBlend.replace,core.MixDirection.mixIn);
      s.updateWorldTransform(core.Physics?.update);
      checkFrame(s,frame,stats);
      assert.deepEqual(hits.map(h=>[h.time,h.data.name,h.intValue]),
        events.filter(e=>e.at>last&&e.at<=frame.time).map(e=>[e.at,e.name,e.payload.int]));
      if(!seek)last=frame.time;
      stats.frames++;
      stats.events+=hits.length;
    }
  }
  assert.ok(stats.untouched<.0001,JSON.stringify(stats));
  assert.equal(stats.axes>armSpec.bake.boneTolerance,baseline,JSON.stringify(stats));
  assert.equal(stats.mesh>.02,baseline,JSON.stringify(stats));
  return stats;
}

// Also isolate a long-axis scale and a live spring. Both older readers that
// skip the physics block and newer readers that support it must see the keys.
function isolated(model,id,{simplify=false,bones=true}={}){
  const [ox,oy]=model.interop?.['spine-4.2']?.origin??[0,0];
  const {data}=exportMixedSpine(model,{animation:'take',bake:{bones}});
  if(simplify){
    const axes=data.animations.take.bones[id];
    axes.scalex=[axes.scalex[0],axes.scalex.at(-1)];
  }
  const parsed=new core.SkeletonJson(loader).readSkeletonData(JSON.parse(JSON.stringify(data)));
  const motion=parsed.findAnimation('take'),s=new core.Skeleton(parsed),bone=s.findBone(id);
  const times=Array.from({length:961},(_,i)=>({time:i/960}));
  let axes=0,at=0,previous=-1;
  for(const {time,skeleton} of evaluateFrames(model,times,{bones:[id]})){
    if(previous>=0)s.update?.(time-previous);
    motion.apply(s,previous,time,false,[],1,core.MixBlend.replace,core.MixDirection.mixIn);
    s.updateWorldTransform(core.Physics?.update);
    const world=[bone.a,-bone.c,-bone.b,bone.d,bone.worldX+ox,oy-bone.worldY];
    const error=boneDeviation(world,skeleton.world.get(id),bone.data.length);
    if(error>axes){axes=error;at=time;}
    previous=time;
  }
  assert.equal(axes>.01,simplify,JSON.stringify({id,axes,at}));
  return {frames:times.length,axes,at};
}

console.log(JSON.stringify({bake:report.bake,direct:verify(old,true),doubled:verify(doubled,true),mixed:verify(data),
  seek:verify(data,false,true),reopened:verify(edited),
  linear:isolated(wideScale(),'root',{simplify:true}),scaled:isolated(wideScale(),'root'),
  followed:isolated(follower(),'tag'),spring:isolated(tail(),'tip'),path:isolated(belt(),'c',{bones:['a','b','c']})},null,2));
