// Independent verifier invoked with an unpacked third-party SDK and two explicit files.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {documentSession,sample} from './model.mjs';
import {makeSkeleton} from './skeleton.mjs';

const [sdk,native,out]=process.argv.slice(2);
const core=vm.runInNewContext(fs.readFileSync(sdk,'utf8')+'\nspine;', {console,performance});
const json=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const doc=documentSession(json(native)).model,parsed=json(out);
const reader=new core.SkeletonJson({newRegionAttachment:(_skin,name,path)=>new core.RegionAttachment(name,path)});
const data=reader.readSkeletonData(parsed), sk=new core.Skeleton(data), meta=doc.interop['spine-4.2'],rig=makeSkeleton(doc.rig);
assert.equal(sk.bones.length,parsed.bones.length);assert.equal(sk.slots.length,parsed.slots.length);
const regions=meta.regions.filter(r=>parsed.skins[0]?.attachments[r.slot]?.[r.key]);
for(const r of regions) {
  const attachment=data.defaultSkin.getAttachment(data.findSlot(r.slot).index,r.key);
  assert.equal(attachment.width,r.region.width);assert.equal(attachment.height,r.region.height);
}
const anim=data.findAnimation(meta.master);assert.ok(anim);
const samples=17,origin=meta.origin;let maxError=0,peak;
for(let i=0;i<samples;i++) {
  const t=doc.animation.duration*i/(samples-1);
  sk.setToSetupPose();anim.apply(sk,0,t,false,[],1,core.MixBlend.replace,core.MixDirection.mixIn);
  sk.updateWorldTransform();
  const source=rig(sample(doc,t)).world;
  for(const b of sk.bones) {
    const expected=[b.a,-b.c,-b.b,b.d,b.worldX+origin[0],origin[1]-b.worldY];
    const diff=Math.max(...source.get(b.data.name).map((v,k)=>Math.abs(v-expected[k])));
    if(diff>maxError){maxError=diff;peak={t,bone:b.data.name,official:expected,studio:source.get(b.data.name)};}
  }
}
// The independent reader uses float32 storage; the native project retains double-precision SVG coordinates.
assert.ok(maxError<0.001,'official runtime max component difference '+maxError+' '+JSON.stringify(peak));
console.log(JSON.stringify({officialRuntime:'4.2.22',bones:sk.bones.length,regions:regions.length,samples,maxError}));
