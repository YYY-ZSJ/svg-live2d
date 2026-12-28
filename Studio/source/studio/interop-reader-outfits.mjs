// Optional check of setup attachments and conditional bones. No avatar art or rendering.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {measureModel} from './interop-reader-model.mjs';
import {exportFormat} from './interop.mjs';
import {outfitActivation} from './outfit-activation.mjs';
import {bindSlots} from './modeling-outfits.mjs';

const [sdk,file]=process.argv.slice(2),fmt='spine-4.2';
const core=vm.runInNewContext(fs.readFileSync(sdk,'utf8')+'\nspine;',{console,performance});
const input=fs.readFileSync(file),src=JSON.parse(input);
const {model,imported}=measureModel(src,[512,512]);
const {data}=exportFormat(model,fmt),meta=model.interop[fmt];
const parts=new Map(meta.regions.map(r=>[r.target,r]));
const names=meta.variants.map(v=>v.name);
const combos=[[],...names.map(id=>[id]),...names.flatMap(a=>names.filter(b=>b!==a).map(b=>[a,b])),names];
const variant=new Map(meta.variants.map(v=>[v.name,v.id]));
const slots=new Map(model.rig.slots.map(s=>[s.id,s]));
const read=raw=>new core.SkeletonJson({
  newRegionAttachment:(_,name,path)=>new core.RegionAttachment(name,path),
  newMeshAttachment:(_,name,path)=>new core.MeshAttachment(name,path),
  newPathAttachment:(_,name)=>new core.PathAttachment(name)
}).readSkeletonData(JSON.parse(JSON.stringify(raw)));

function compare(raw){
  const reference=read(raw);
  const out={combos:0,bones:0,slots:0,skippedSlots:[],boneErrors:0,slotErrors:0};
  out.skippedSlots=Array.from(reference.slots.filter(s=>!slots.has(s.name)),s=>s.name);
  for(const ids of combos){
    const actor=new core.Skeleton(reference),combined=new core.Skin('test');
    for(const id of ids)combined.addSkin(reference.findSkin(id));
    actor.setSkin(combined);actor.setToSetupPose();
    const rig={...model.rig,outfitStack:ids.map(id=>variant.get(id))};
    const enabled=outfitActivation(rig),visible=bindSlots(rig)({}).slotDetails;
    for(const b of actor.bones){
      const id=b.data.name,expected=b.active,actual=enabled.bones.has(id);
      if(expected!==actual){out.firstBone??={ids,id,expected,actual};out.boneErrors++;}
      out.bones++;
    }
    for(const slot of actor.slots){
      const id=slot.data.name;
      if(!slots.has(id)||!slot.bone.active)continue;
      const {choice,base}=visible[id],part=parts.get(slots.get(id).choices[choice]);
      const item=slot.getAttachment(),expected=item?.path??item?.name??null;
      const actual=!part||part.placeholder?null:part.region?.path??part.region?.name??base;
      if(expected!==actual){out.firstSlot??={ids,id,expected,actual};out.slotErrors++;}
      out.slots++;
    }
    out.combos++;
  }
  return out;
}

const result={sha256:createHash('sha256').update(input).digest('hex'),version:src.skeleton.spine,
  skins:data.skins.length,bones:imported.bones,conditional:data.bones.filter(b=>b.skin).length,
  memberships:data.skins.flatMap(s=>s.bones??[]).length,source:compare(src),roundtrip:compare(data)};
console.log(JSON.stringify(result));
assert.deepEqual(data.skins.map(s=>s.bones),src.skins.map(s=>s.bones));
for(const r of [result.source,result.roundtrip])assert.equal(r.slotErrors+r.boneErrors,0);
