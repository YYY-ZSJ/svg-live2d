// Offline interoperability check. The optional reader is supplied by the caller.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {exportMixedSpine} from './interop-asset-spine-bake.mjs';
import {exportFormat} from './interop.mjs';
import {neighbor32} from './interop-spine-tracks.mjs';
import {nativeMesh} from './interop-reader-refine.mjs';
import {orderScene,sampleOrder,openSleeve} from './test_interop_order_fixture.mjs';
import {createInstance,loadModel} from './web-runtime.mjs';

const [sdk]=process.argv.slice(2);
const core=vm.runInNewContext(fs.readFileSync(sdk,'utf8')+'\nspine;', {console,performance});
const {model}=orderScene({reverse:true,shading:true});
const options={animation:'take',bake:{deforms:true,tolerance:.0002}};
const original=exportMixedSpine(model,options).data;
const {data,report}=exportMixedSpine(model,{...options,bake:{...options.bake,orders:true,snapSteps:true}});
const reopened=openSleeve(JSON.parse(JSON.stringify(data))).model;
const rewritten=exportFormat(reopened,'spine-4.2').data;
const [ox,oy]=model.interop['spine-4.2'].origin;
const owner=new Map(model.rig.slots.flatMap(s=>Object.values(s.choices).map(k=>[k,s.id])));
const times=new Set(Array.from({length:1921},(_,i)=>i/960));
for(const {time} of data.animations.take.drawOrder)if(time>0&&time<2)
  for(const t of [neighbor32(time,-1),time,neighbor32(time,1)])times.add(t);

function read(json,skin){
  const loader={newRegionAttachment:(_,id,path)=>new core.RegionAttachment(id,path),
    newMeshAttachment:(_,id,path)=>new core.MeshAttachment(id,path),
    newPointAttachment:(_,id)=>new core.PointAttachment(id),newClippingAttachment:(_,id)=>new core.ClippingAttachment(id)};
  const parsed=new core.SkeletonJson(loader).readSkeletonData(JSON.parse(JSON.stringify(json)));
  const s=new core.Skeleton(parsed),motion=parsed.findAnimation('take'),clipper=new core.SkeletonClipping();
  s.setSkinByName(skin);
  assert.equal(motion.duration,2);
  return t=>{
    const hits=[],masked=[];
    s.setToSetupPose();
    motion.apply(s,-1,t,false,hits,1,core.MixBlend.replace,core.MixDirection.mixIn);
    s.updateWorldTransform(core.Physics?.update);
    for(const slot of s.drawOrder){
      if(slot.attachment instanceof core.ClippingAttachment)clipper.clipStart(slot,slot.attachment);
      if(clipper.isClipping())masked.push(slot.data.name);
      clipper.clipEndWithSlot(slot);
    }
    clipper.clipEnd();
    const slot=s.findSlot('sleeve'),mesh=slot.attachment,points=[];
    mesh.computeWorldVertices(slot,0,mesh.worldVerticesLength,points,0,2);
    return {order:Array.from(s.drawOrder,o=>o.data.name),masked,events:hits.map(e=>e.intValue),
      vertices:points.map((v,i)=>i%2?oy-v:ox+v)};
  };
}

function compare(json,baseline=false){
  const order=sampleOrder(model),actor=createInstance(loadModel(model));
  const summary={samples:0,orderMismatch:0,clipMismatch:0,eventMismatch:0,vertices:0,maxWorldError:0};
  const same=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
  try{
    for(const [i,{name}] of data.skins.entries()){
      const external=read(json,name),native=nativeMesh(model,model.animation,model.rig.skins[i]);
      for(const t of [...times].sort((a,b)=>a-b)){
        const frame=external(t),local=native(t);
        const clip=actor.seek(t).modeling.attachments['SpineClipShape.cut.blade'];
        const targets=[...new Set(clip.targets.map(id=>owner.get(id)))];
        const hits=model.animation.events.filter(e=>e.time<=t).map(e=>e.payload.int);
        summary.samples++;
        if(!same(order(t),frame.order))summary.orderMismatch++;
        if(!clip.active||!same(targets,frame.masked))summary.clipMismatch++;
        if(!same(hits,frame.events))summary.eventMismatch++;
        assert.equal(frame.vertices.length,local.length*2);
        for(const [j,[x,y]] of local.entries()){
          summary.vertices++;
          const error=Math.hypot(x-frame.vertices[j*2],y-frame.vertices[j*2+1]);
          summary.maxWorldError=Math.max(summary.maxWorldError,error);
        }
      }
    }
  }finally{actor.dispose();}
  assert.equal(summary.eventMismatch,0);
  assert.ok(summary.maxWorldError<.0004,JSON.stringify(summary));
  for(const key of ['orderMismatch','clipMismatch'])assert.equal(summary[key]>0,baseline,JSON.stringify(summary));
  return summary;
}

console.log(JSON.stringify({bake:report.bake,times:times.size,skins:data.skins.map(s=>s.name),
  deformationOnly:compare(original,true),mixed:compare(data),reopened:compare(rewritten)},null,2));
