// Optional numeric checks only, using a user-supplied reader. No renderer or texture data.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {measureModel} from './interop-reader-model.mjs';
import {exportFormat} from './interop.mjs';
import {animatedSkeleton} from './animated-skeleton.mjs';
import {sample} from './model.mjs';
import {propertySampler} from './property-sampler.mjs';
import {neighbor32} from './interop-spine-tracks.mjs';

const [sdk,file='test_interop_ik.json',section='ik']=process.argv.slice(2);
const core=vm.runInNewContext(fs.readFileSync(sdk,'utf8')+'\nspine;',{console,performance});
const transformShear=process.argv.includes('--first-shear')?'first':'curve';
const all=process.argv.includes('--all');
function reference(raw,skin){
  const reader=new core.SkeletonJson({
    newRegionAttachment:(_,name,path)=>new core.RegionAttachment(name,path),
    newMeshAttachment:(_,name,path)=>new core.MeshAttachment(name,path),
    newPathAttachment:(_,name)=>new core.PathAttachment(name)
  });
  const actor=new core.Skeleton(reader.readSkeletonData(structuredClone(raw)));
  if(skin)actor.setSkin(actor.data.findSkin(skin));
  return (label,time)=>{
    actor.setToSetupPose();
    const clip=actor.data.findAnimation(label);
    clip.apply(actor,0,time,false,[],1,core.MixBlend.replace,core.MixDirection.mixIn);
    actor.updateWorldTransform(core.Physics?.update);
    return new Map(Array.from(actor.bones.filter(b=>b.active),b=>[b.data.name,[b.a,-b.c,-b.b,b.d,b.worldX,-b.worldY]]));
  };
}
function samples(clip){
  const times=new Set(Array.from({length:Math.ceil(clip.duration*120)+1},(_,i)=>Math.min(clip.duration,i/120)));
  for(const row of clip.propertyTracks??[])for(const [t] of row.keys){
    times.add(Math.fround(t));
    if(t>0)times.add(neighbor32(t,-1));
    if(t<clip.duration)times.add(neighbor32(t,1));
  }
  return times;
}

const difference=(a,b)=>Math.max(...a.map((x,i)=>Math.abs(x-b[i])));
function compareSkin(result,skin,baseline,data,model,selected){
  const original=reference(baseline,skin),returned=reference(data,skin);
  const outfitStack=skin?[model.interop['spine-4.2'].variants.find(v=>v.name===skin).id]:[];
  const rig={...model.rig,outfitStack};
  for(const clip of model.animation.clips){
    const doc={...model,rig,animation:clip},solve=animatedSkeleton(doc),props=propertySampler(doc);
    for(const t of samples(clip)){
      const a=original(clip.label,t),b=returned(clip.label,t),c=solve(sample(doc,t),props(t));
      if(all){
        assert.equal(a.size,b.size,'导回前后启用骨骼数不一致');
        assert.equal(a.size,c.activeBones.size,'导入前后启用骨骼数不一致');
      }
      for(const [id,expected] of a){
        if(!all&&!selected.has(id))continue;
        assert.ok(b.has(id)&&c.activeBones.has(id),skin+'/'+id+' 没有同步启用');
        const diff=difference(expected,c.world.get(id));
        if(diff>result.vsStudio)result.peak={id,time:t,clip:clip.label,skin};
        result.vsStudio=Math.max(result.vsStudio,diff);
        result.roundtrip=Math.max(result.roundtrip,difference(expected,b.get(id)));
        result.matrices++;
      }
      result.frames++;
    }
    result.clips++;
  }
}

function compare(src,input){
  const {model,imported}=measureModel(src,[0,0],{transformShear});
  const {data,report}=exportFormat(model,'spine-4.2');
  const outfits=process.argv.includes('--outfits')?(src.skins??[]).filter(s=>s[section]?.length).map(s=>s.name):[];
  const selected=new Set((src[section]??[]).flatMap(c=>[...c.bones,c.target]));
  const result={section,all,transformShear,sha256:createHash('sha256').update(input).digest('hex'),clips:0,frames:0,matrices:0,
    importWarnings:imported.losses.length,exportWarnings:report.losses.length,vsStudio:0,roundtrip:0};
  // Early 4.2 readers still use the 4.1 property name for inheritance.
  const baseline=structuredClone(src);
  if(process.argv.includes('--inherit-alias')){
    result.inheritAliases=0;
    for(const bone of baseline.bones)if(bone.inherit&&!bone.transform){
      bone.transform=bone.inherit;
      result.inheritAliases++;
    }
  }
  for(const skin of [null,...outfits])compareSkin(result,skin,baseline,data,model,selected);
  result.skinSets=1+outfits.length;
  assert.equal(result.clips,result.skinSets*Object.keys(src.animations).length);
  assert.equal(data[section].length,src[section].length);
  return result;
}


if(process.argv.includes('--path-cases')){
  const {pathCases}=await import('./test_interop_path_fixture.mjs');
  const summary={cases:0,frames:0,matrices:0,vsStudio:0,roundtrip:0};
  for(const src of pathCases()){
    const r=compare(src,JSON.stringify(src));
    summary.cases++;
    for(const key of ['frames','matrices'])summary[key]+=r[key];
    for(const key of ['vsStudio','roundtrip'])summary[key]=Math.max(summary[key],r[key]);
    assert.ok(r.matrices>0&&r.vsStudio<.001&&r.roundtrip<.001,JSON.stringify([summary.cases,r]));
  }
  console.log(JSON.stringify(summary));
}else{
  const input=fs.readFileSync(file),result=compare(JSON.parse(input),input);
  console.log(JSON.stringify(result));
  assert.ok(result.matrices>0&&result.vsStudio<.001&&result.roundtrip<.001,JSON.stringify(result));
}
