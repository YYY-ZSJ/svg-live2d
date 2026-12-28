// Optional numeric interoperability check. No artwork, atlas, renderer or SDK is part of the project.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {measureModel} from './interop-reader-model.mjs';
import {sample} from './model.mjs';
import {exportFormat} from './interop.mjs';
import {animatedSkeleton} from './animated-skeleton.mjs';
import {bindSlots} from './modeling-outfits.mjs';
import {propertySampler} from './property-sampler.mjs';
import {sampleSurface} from './surface-plan.mjs';
import {cageBasis} from './skin-surface.mjs';
import {unit} from './geometry.mjs';
import {externalOrder,subdivide} from './interop-reader-refine.mjs';

const [sdk,file]=process.argv.slice(2);
const core=vm.runInNewContext(fs.readFileSync(sdk,'utf8')+'\nspine;',{console,performance});
const input=fs.readFileSync(file),src=JSON.parse(input);
const origin=[512,512],fmt='spine-4.2';

const {model,imported}=measureModel(src,origin);
assert.deepEqual(imported.losses,[]);
if(process.argv.includes('--refine'))subdivide(model);
const {data,report:exported}=exportFormat(model,fmt);
const meta=model.interop[fmt];
const parts=new Map(meta.regions.map(v=>[v.target,v]));
const slots=new Map(model.rig.slots.map(s=>[s.id,s]));
const surfaces=new Map(model.rig.skins.filter(s=>s.mesh).map(s=>[s.target,{
  skin:s,forms:[],root:unit,rootInverse:unit,rest:s.mesh.vertices,basis:cageBasis(s.mesh),order:externalOrder(s.mesh)
}]));
const links=new Map(model.rig.meshLinks?.map(l=>[l.target,l]));
const frames=clip=>new Set([
  ...Array.from({length:Math.ceil(clip.duration*120)+1},(_,i)=>Math.min(i/120,clip.duration)),
  ...[...Object.values(clip.tracks),...(clip.propertyTracks??[]).map(r=>r.keys)]
    .flatMap(track=>track.flatMap(([t])=>[t,Math.fround(t)]))
]);

function meshPoints(target,pose,props,solved,original){
  const link=links.get(target);
  const record=surfaces.get(link?model.rig.skins.find(s=>s.id===link.source).target:target);
  const id=link?.ownDeform?link.id:record.skin.id;
  const points=sampleSurface(record,pose,solved,unit,{controls:new Map(),offsets:props.deforms[id]}).posedVertices;
  if(!record.order)return points;
  if(original)return points.slice(0,-record.skin.mesh.refinements.length);
  return record.order.map(i=>points[i]);
}

function checkFrame(official,native,time,report){
  const {motion,actor}=official,{doc,solve,propsAt,bind}=native;
  actor.setToSetupPose();
  motion.apply(actor,0,time,false,[],1,core.MixBlend.replace,core.MixDirection.mixIn);
  actor.updateWorldTransform(core.Physics?.update);
  const pose=sample(doc,time),props=propsAt(time),solved=solve(pose,props);
  const visible=bind(pose,props.slots,time,props.tints).slots;
  for(const bone of actor.bones){
    const expected=[bone.a,-bone.c,-bone.b,bone.d,bone.worldX+origin[0],origin[1]-bone.worldY];
    const actual=solved.world.get(bone.data.name);
    for(let i=0;i<6;i++)report.maxBone=Math.max(report.maxBone,Math.abs(expected[i]-actual[i]));
  }
  for(const slot of actor.slots){
    const id=slot.data.name,choice=visible[id],target=slots.get(id).choices[choice];
    const attachment=slot.getAttachment(),part=parts.get(target);
    if(!attachment)assert.ok(!part||part.placeholder,id+' should be empty at '+time);
    else assert.equal(attachment.name,part?.region?.name??part?.attachment??part?.key,id+' at '+time);
    report.slots++;
    if(!(attachment instanceof core.MeshAttachment))continue;
    const count=attachment.worldVerticesLength,points=new Array(count);
    attachment.computeWorldVertices(slot,0,count,points,0,2);
    const actual=meshPoints(target,pose,props,solved,official.original);
    assert.equal(actual.length*2,count);
    for(const [i,[x,y]] of actual.entries()){
      const diff=Math.hypot(x-origin[0]-points[2*i],y-origin[1]+points[2*i+1]);
      if(diff>report.maxPoint)report.peak={time,id,i};
      report.maxPoint=Math.max(report.maxPoint,diff);
    }
    report.points+=actual.length;
    if(links.has(target))report.linkedPoints+=actual.length;
  }
  report.frames++;
}

function measure(source){
  const reader=new core.SkeletonJson({
    newRegionAttachment:(_,name,path)=>new core.RegionAttachment(name,path),
    newMeshAttachment:(_,name,path)=>new core.MeshAttachment(name,path)
  });
  const reference=reader.readSkeletonData(JSON.parse(JSON.stringify(source)));
  const report={frames:0,slots:0,points:0,linkedPoints:0,maxBone:0,maxPoint:0};
  for(const skin of src.skins){
    const actor=new core.Skeleton(reference);
    actor.setSkinByName(skin.name);
    const outfit=meta.variants.find(v=>v.name===skin.name);
    const rig={...model.rig,outfitStack:outfit?[outfit.id]:[]};
    const bind=bindSlots(rig);
    for(const clip of model.animation.clips){
      const motion=reference.findAnimation(clip.label),doc={...model,rig,animation:clip};
      const native={doc,bind,solve:animatedSkeleton(doc),propsAt:propertySampler(doc)};
      for(const time of frames(clip))checkFrame({motion,actor,original:source===src},native,time,report);
    }
  }
  return report;
}
const result={sha256:createHash('sha256').update(input).digest('hex'),reader:src.skeleton.spine,imported,exported,
  source:measure(src),roundtrip:measure(data)};
console.log(JSON.stringify(result));
for(const r of [result.source,result.roundtrip]){
  assert.ok(r.linkedPoints>0);
  assert.ok(r.maxPoint<.001&&r.maxBone<.001,JSON.stringify(r));
}
