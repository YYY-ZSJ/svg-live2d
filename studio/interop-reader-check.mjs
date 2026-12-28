// Independent verifier invoked with an unpacked third-party SDK and two explicit files.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {documentSession,sample} from './model.mjs';
import {animatedSkeleton} from './animated-skeleton.mjs';
import {orderChoice} from './drawing-order.mjs';
import {bindAttachments} from './modeling-attachments.mjs';
import {bindSlots} from './modeling-outfits.mjs';
import {neutralTint,tintChannels} from './slot-tint.mjs';
import {propertySampler} from './property-tracks.mjs';

const [sdk,native,out,original]=process.argv.slice(2);
const core=vm.runInNewContext(fs.readFileSync(sdk,'utf8')+'\nspine;', {console,performance});
const json=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const doc=documentSession(json(native)).model,parsed=json(out);
const reader=new core.SkeletonJson({newRegionAttachment:(_skin,name,path)=>new core.RegionAttachment(name,path),
  newBoundingBoxAttachment:(_skin,name)=>new core.BoundingBoxAttachment(name),
  newPointAttachment:(_skin,name)=>new core.PointAttachment(name),
  newClippingAttachment:(_skin,name)=>new core.ClippingAttachment(name)});
const data=reader.readSkeletonData(parsed), sk=new core.Skeleton(data), meta=doc.interop['spine-4.2'],rig=animatedSkeleton(doc),props=propertySampler(doc);
assert.equal(sk.bones.length,parsed.bones.length);assert.equal(sk.slots.length,parsed.slots.length);
const regions=meta.regions.filter(r=>!r.geometryId&&parsed.skins[0]?.attachments[r.slot]?.[r.key]);
for(const r of regions) {
  const attachment=data.defaultSkin.getAttachment(data.findSlot(r.slot).index,r.key);
  assert.equal(attachment.width,r.region.width);assert.equal(attachment.height,r.region.height);
}
const origin=meta.origin,frames=Math.ceil(doc.animation.duration*120);
const times=new Set(Array.from({length:frames+1},(_,i)=>Math.min(i/120,doc.animation.duration)));
for(const keys of [...Object.values(doc.animation.tracks),...doc.animation.propertyTracks?.map(r=>r.keys)??[]]){
  for(const [time] of keys){times.add(time);times.add(Math.fround(time));}
}
const bind=bindSlots(doc.rig),shapes=bindAttachments(doc.rig,null,doc.source.svg);
const nativeSlots=new Map(doc.rig.slots?.map(s=>[s.id,s]));
const owners=new Map([...nativeSlots].flatMap(([id,s])=>Object.values(s.choices).map(target=>[target,id])));
function geometryError(skeleton,slot,shape,info){
  const external=slot.attachment,current=shape[info.geometryId];
  assert.ok(current.active);
  if(current.kind==='point'){
    const p=external.computeWorldPosition(slot.bone,new core.Vector2());
    const angle=external.computeWorldRotation(slot.bone);
    assert.ok(Math.abs(Math.sin((current.angle+angle)*Math.PI/360))<1e-5);
    return {size:1,error:Math.hypot(p.x+origin[0]-current.point[0],origin[1]-p.y-current.point[1])};
  }
  const n=external.worldVerticesLength,points=new Array(n);
  external.computeWorldVertices(slot,0,n,points,0,2);
  assert.equal(current.points.length*2,n);
  if(info.cutId){
    const active=shape[info.cutId],order=Array.from(skeleton.drawOrder,s=>s.data.name);
    const start=order.indexOf(slot.data.name),end=order.indexOf(external.endSlot?.name);
    assert.ok(active.active);
    const expected=order.slice(start,end<=start?undefined:end+1);
    assert.deepEqual([...new Set(active.targets.map(id=>owners.get(id)))],expected);
    assert.deepEqual(active.points,current.points);
  }
  const error=Math.max(...current.points.map(([x,y],i)=>Math.hypot(points[2*i]+origin[0]-x,origin[1]-points[2*i+1]-y)));
  return {size:n/2,error};
}
function compare(source){
  const data=reader.readSkeletonData(source),skeleton=new core.Skeleton(data),anim=data.findAnimation(meta.master);
  assert.ok(anim);
  let maxError=0,maxTintError=0,peak,tintPeak,switches=0,orderChecks=0,maxVertexError=0,vertices=0;
  for(const s of skeleton.slots){
    const row=nativeSlots.get(s.data.name);
    if(!row)continue;
    for(const target of Object.values(row.choices)){
      const rule=doc.rig.composites?.find(r=>r.target===target);
      const blend=rule?.mode==='add-glow'&&rule.alphaMode==='disjoint'?'additive':rule?.mode??'normal';
      assert.equal(blend,core.BlendMode[s.data.blendMode].toLowerCase());
    }
  }
  for(const t of times){
    skeleton.setToSetupPose();anim.apply(skeleton,0,t,false,[],1,core.MixBlend.replace,core.MixDirection.mixIn);
    skeleton.updateWorldTransform();
    const pose=sample(doc,t),properties=props(t),solved=rig(pose,properties),world=solved.world;
    const {slots}=bind(pose,properties.slots,t,properties.tints);
    const shape=shapes(solved,slots,properties.bounds,properties.orders,pose);
    for(const rule of doc.rig.orders??[]){
      const {requested}=orderChoice(rule,pose,properties.orders[rule.id],rule.targets);
      const actual=[...new Set(requested.map(id=>owners.get(id)))];
      const expected=Array.from(skeleton.drawOrder,s=>s.data.name).filter(id=>nativeSlots.has(id));
      assert.deepEqual(actual,expected,'绘序 '+t);
      orderChecks++;
    }
    for(const slot of skeleton.slots){
      const id=slot.data.name,s=nativeSlots.get(id);
      if(!s)continue;
      const choice=meta.empty.some(r=>r.slot===id&&r.choice===slots[id])?null:slots[id];
      assert.equal(choice,slot.attachment?.name??null,id+' 附件 '+t);switches++;
      const info=meta.regions.find(r=>r.slot===id&&r.key===choice&&r.geometryId);
      if(info){
        const {size,error}=geometryError(skeleton,slot,shape,info);
        maxVertexError=Math.max(maxVertexError,error);vertices+=size;
      }
      const tint={...neutralTint,...s.tint,...properties.tints?.[id]},light=slot.color,dark=slot.darkColor;
      const expected=[light.r,light.g,light.b,dark?.r??0,dark?.g??0,dark?.b??0,light.a];
      const diff=Math.max(...tintChannels.map((c,i)=>Math.abs(tint[c]-expected[i])));
      if(diff>maxTintError){maxTintError=diff;tintPeak={id,t,tint,expected};}
    }
    for(const b of skeleton.bones){
      const expected=[b.a,-b.c,-b.b,b.d,b.worldX+origin[0],origin[1]-b.worldY];
      const actual=world.get(b.data.name);
      const diff=Math.max(...actual.map((v,k)=>Math.abs(v-expected[k])));
      if(diff>maxError){maxError=diff;peak={t,bone:b.data.name,official:expected,studio:actual};}
    }
  }
  assert.ok(maxError<0.001,'official runtime max component difference '+maxError+' '+JSON.stringify(peak));
  const tolerance=source===parsed?1/510+1e-5:1e-5;
  assert.ok(maxTintError<=tolerance,'slot color '+maxTintError+' '+JSON.stringify(tintPeak));
  assert.ok(maxVertexError<.001,'geometry '+maxVertexError);
  return {maxError,maxTintError,switches,orderChecks,maxVertexError,vertices};
}
console.log(JSON.stringify({officialRuntime:'4.2.22',bones:sk.bones.length,regions:regions.length,samples:times.size,
  source:compare(json(original)),roundTrip:compare(parsed)}));
