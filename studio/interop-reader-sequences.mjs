// Supply a local 4.2 reader. All artwork is represented by numeric placeholders.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {sequenceFixture,linkedSequence,importSequence} from './test_interop_sequence_fixture.mjs';
import {nativeMesh} from './interop-reader-refine.mjs';
import {exportFormat} from './interop.mjs';
import {sample} from './model.mjs';
import {bindSlots} from './modeling-outfits.mjs';

const core=vm.runInNewContext(fs.readFileSync(process.argv[2],'utf8')+'\nspine;',{console,performance});
function reader(data){
  const loader={
    newRegionAttachment:(_,id,path)=>new core.RegionAttachment(id,path),
    newMeshAttachment:(_,id,path)=>new core.MeshAttachment(id,path)
  };
  const desc=new core.SkeletonJson(loader).readSkeletonData(JSON.parse(JSON.stringify(data)));
  const actor=new core.Skeleton(desc),slot=actor.slots[0];
  return (name,t)=>{
    actor.setToSetupPose();
    const clip=desc.findAnimation(name);
    clip.apply(actor,0,t,false,[],1,core.MixBlend.replace,core.MixDirection.mixIn);
    actor.updateWorldTransform(core.Physics?.update);
    const a=slot.getAttachment();
    if(!a)return {};
    const frame=slot.sequenceIndex<0?a.sequence?.setupIndex:slot.sequenceIndex;
    const path=a.sequence?a.sequence.getPath(a.path,frame):a.path;
    const points=[];
    if(a instanceof core.MeshAttachment)a.computeWorldVertices(slot,0,a.worldVerticesLength,points,0,2);
    return {path,points};
  };
}
function compare(mesh,fps,linked=false){
  const item=linked?linkedSequence():sequenceFixture(mesh),times=Array.from({length:361},(_,i)=>i/240);
  if(fps){
    for(const animation of Object.values(item.data.animations)){
      const [a,b]=animation.attachments.default.sleeve.band.sequence;
      a.time=.11;a.delay=1/fps;b.time=.7555;
    }
    for(let i=0;.11+i/fps<=1.5;i++)times.push(.11+i/fps);
  }
  const source=reader(item.data);
  const {model,report}=importSequence(item);
  assert.deepEqual(report.losses,[]);
  const result=reader(exportFormat(model,'spine-4.2').data),slots=bindSlots(model.rig);
  const {choices}=model.rig.slots[0];
  const stats={mesh,linked,frames:0,hidden:0,points:0,paths:{},peakNative:0,peakRoundtrip:0};
  for(const clip of model.animation.clips){
    const doc={...model,animation:clip};
    const owner=model.rig.skins.find(s=>s.mesh),evaluate=mesh?nativeMesh(model,clip,owner):null;
    const separate=new Map((model.rig.meshLinks??[]).filter(l=>l.ownDeform)
      .map(link=>[link.target,nativeMesh(model,clip,owner,link.id)]));
    for(const t of new Set(times)){
      const ref=source(clip.label,t),back=result(clip.label,t);
      const choice=slots(sample(doc,t),{},t).slots.sleeve;
      const target=choices[choice];
      const expected=target.startsWith('SpineEmpty.')?undefined:target;
      assert.equal(ref.path,expected,'Studio '+clip.label+' '+t);
      assert.equal(back.path,ref.path,'roundtrip '+clip.label+' '+t);
      stats.frames++;
      if(!ref.path){stats.hidden++;continue;}
      stats.paths[ref.path]=(stats.paths[ref.path]??0)+1;
      assert.equal(ref.points.length,back.points.length);
      if(!ref.points.length)continue;
      const actual=(separate.get(target)??evaluate)(t).flatMap(([x,y])=>[x,-y]);
      assert.equal(actual.length,ref.points.length);
      for(const [i,v] of ref.points.entries()){
        stats.peakNative=Math.max(stats.peakNative,Math.abs(v-actual[i]));
        stats.peakRoundtrip=Math.max(stats.peakRoundtrip,Math.abs(v-back.points[i]));
      }
      stats.points+=actual.length/2;
    }
  }
  assert.ok(stats.peakNative<.001&&stats.peakRoundtrip<.001,JSON.stringify(stats));
  return stats;
}
const rates=[7,10,12,17,23.976,24,29.97,30,48,60];
const clocks=rates.map(fps=>({fps,checked:compare(false,fps).frames}));
console.log(JSON.stringify({region:compare(false),mesh:compare(true),linked:compare(true,null,true),clocks}));
