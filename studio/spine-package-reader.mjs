// 仅用于离线验收。SDK 由 Python 入口核对摘要后提供。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const core=vm.runInNewContext(fs.readFileSync(process.argv[2],'utf8')+'\nspine;', {console,performance});
const {skeleton,atlas,pages,manifest,reference}=JSON.parse(fs.readFileSync(0,'utf8'));
const texture=new core.TextureAtlas(atlas);
assert.ok(texture.regions.length>0 && ['frames','rig'].includes(manifest.mode));
assert.deepEqual(Array.from(texture.pages,p=>p.name).sort(),Object.keys(pages).sort());
for(const page of texture.pages) assert.deepEqual([page.width,page.height],pages[page.name],page.name);
for(const r of texture.regions) {
  const page=manifest.atlas?.pages.find(p=>p.regions.some(entry=>entry.name===r.name));
  assert.equal(r.page.name,page?.name??'images/'+r.name+'.png');
  if(page){
    const entry=page.regions.find(v=>v.name===r.name);
    assert.deepEqual([r.x,r.y,r.width,r.height],[entry.x,entry.y,entry.width,entry.height]);
    assert.equal(r.page.pma,manifest.atlas.pma);
  }
  assert.ok(r.x>=0 && r.y>=0 && r.width>0 && r.height>0 && r.x+r.width<=r.page.width && r.y+r.height<=r.page.height,r.name);
}

const data=new core.SkeletonJson(new core.AtlasAttachmentLoader(texture)).readSkeletonData(skeleton);
const sk=new core.Skeleton(data),clip=data.findAnimation('animation');
assert.ok(sk.bones.length && sk.slots.length && clip?.duration>0);
const tolerance=manifest.duration*2**-22;
const spatialTolerance=0.001;
assert.ok(Math.abs(clip.duration-manifest.duration)<=tolerance,'动画时长不一致');
let samples=0;
function pose(t,loop=false) {
  sk.setToSetupPose();
  clip.apply(sk,-1,t,loop,[],1,core.MixBlend.replace,core.MixDirection.mixIn);
  sk.updateWorldTransform(core.Physics?.update);
  for(const b of sk.bones) assert.ok([b.a,b.b,b.c,b.d,b.worldX,b.worldY].every(Number.isFinite),b.data.name);
  samples++;
}

let end=0;
for(const {time,duration} of manifest.frames){
  assert.ok(Math.abs(time-end)<=tolerance && duration>0,'帧区间不连续');
  end=time+duration;
}
assert.ok(Math.abs(end-manifest.duration)<=tolerance);

function checkFrames(frames) {
  const slot=sk.findSlot('frames');
  assert.ok(slot && frames.length && sk.slots.length===1);
  for(const {time,duration,name} of frames) {
    for(const t of [time,time+duration/2]) {
      pose(t);
      assert.equal(slot.getAttachment()?.region.name,name,'附件帧序不符 @ '+t);
    }
  }
  pose(clip.duration);
  assert.equal(slot.getAttachment()?.region.name,frames.at(-1).name);
  pose(clip.duration,true);
  assert.equal(slot.getAttachment()?.region.name,frames[0].name);
}

function vertices(slot,attachment){
  const mesh=attachment instanceof core.MeshAttachment;
  const out=new Array(mesh?attachment.worldVerticesLength:8).fill(NaN);
  if(mesh)attachment.computeWorldVertices(slot,0,out.length,out,0,2);
  else attachment.computeWorldVertices(slot,out,0,2);
  assert.ok(out.length>=6 && out.every(Number.isFinite),'附件坐标无效 '+slot.data.name);
  return out;
}

function verifyDeform(slot,mesh,keys,i,time){
  const key=keys[i],base=mesh.bones?null:mesh.vertices;
  assert.ok(key && Math.abs(key.time-time)<=tolerance,'变形时刻不匹配 '+slot.data.name);
  assert.equal(slot.deform.length,base?base.length:mesh.vertices.length/3*2);
  for(const [j,value] of slot.deform.entries()){
    const expected=(base?.[j]??0)+(key.vertices?.[j]??0);
    assert.ok(Math.abs(value-expected)<spatialTolerance,'变形偏移不一致 '+slot.data.name+' @ '+time);
  }
}

const maxDelta=(a,b)=>Math.max(...a.map((v,i)=>Math.abs(v-b[i])));
function meshDelta(actual,expected,order){
  assert.equal(actual.length,expected.length*2);
  const points=expected.map((_,i)=>actual.slice(i*2,i*2+2));
  // 第一次求值时确定轮廓重排后的对应关系，后续各帧沿用。
  if(!order.length){
    const pending=new Set(expected.keys());
    for(const point of points){
      const i=Array.from(pending).find(k=>maxDelta(point,expected[k])<spatialTolerance);
      assert.ok(pending.delete(i),'首帧网格坐标不一致');
      order.push(i);
    }
  }
  return Math.max(...points.map((p,i)=>maxDelta(p,expected[order[i]])));
}

function tint(slot){
  const channels=c=>[c?.r??0,c?.g??0,c?.b??0];
  return [...channels(slot.color),...channels(slot.darkColor)];
}
function checkTint(slot,index){
  const name=slot.data.name,keys=skeleton.animations.animation.slots[name];
  const def=skeleton.slots[slot.data.index];
  const light=keys?.rgb2?.[index].light??keys?.rgb?.[index].color??def.color?.slice(0,6)??'ffffff';
  const dark=keys?.rgb2?.[index].dark??def.dark??'000000';
  const expected=(light+dark).match(/../g).map(c=>parseInt(c,16)/255);
  return maxDelta(expected,tint(slot));
}

function checkRig(){
  const {layers,frames}=manifest,tracks=skeleton.animations.animation.attachments?.default;
  assert.deepEqual(Array.from(sk.slots,s=>s.data.name),layers.map(l=>l.slot));
  const orders=layers.map(()=>[]);
  let maxTintError=0,deformSamples=0,maxBoneError=0,maxMeshError=0,maxAttachmentMotion=0,appearanceChanged=false;
  const first=[],initialOrder=()=>Array.from(sk.drawOrder,s=>s.data.name).join('/');
  let baseOrder;
  for(const [i,{time}] of frames.entries()){
    pose(time);
    const ref=reference?.[i];
    if(!i)baseOrder=initialOrder();
    else if(baseOrder!==initialOrder())appearanceChanged=true;
    if(ref?.order)assert.deepEqual(Array.from(sk.drawOrder,s=>s.data.name),ref.order,'绘序不一致 @ '+time);
    for(const slot of sk.slots){
      const alpha=skeleton.animations.animation.slots[slot.data.name]?.alpha;
      maxTintError=Math.max(maxTintError,checkTint(slot,i));
      if(alpha)assert.ok(Math.abs(slot.color.a-alpha[i].value)<spatialTolerance,'透明度不一致 '+slot.data.name+' @ '+time);
    }
    if(ref)for(const [id,matrix] of Object.entries(ref.world)){
      const b=sk.findBone(id);
      assert.ok(b,'缺少源骨 '+id);
      maxBoneError=Math.max(maxBoneError,maxDelta(matrix,[b.a,b.c,b.b,b.d,b.worldX,b.worldY]));
    }
    for(const [j,layer] of layers.entries()){
      const slot=sk.slots[j],a=slot.getAttachment();
      assert.equal(slot.bone.data.name,layer.bone);
      assert.equal(a?.region?.name,layer.slot);
      assert.equal(a instanceof core.MeshAttachment,layer.mesh);
      const points=vertices(slot,a),deform=tracks?.[layer.slot]?.[layer.slot]?.deform;
      if(!i)first.push({points:[...points],alpha:slot.color.a,tint:tint(slot)});
      else{
        maxAttachmentMotion=Math.max(maxAttachmentMotion,maxDelta(points,first[j].points));
        if(Math.abs(first[j].alpha-slot.color.a)>1e-6||maxDelta(first[j].tint,tint(slot))>1e-6)appearanceChanged=true;
      }
      if(deform){verifyDeform(slot,a,deform,i,time);deformSamples++;}
      if(ref && layer.mesh)maxMeshError=Math.max(maxMeshError,meshDelta(points,ref.points[layer.slot],orders[j]));
    }
  }
  assert.ok(maxBoneError<spatialTolerance && maxMeshError<spatialTolerance,'世界坐标超差 '+JSON.stringify({maxBoneError,maxMeshError}));
  assert.ok(maxTintError<spatialTolerance,'双色读取超差 '+maxTintError);
  const result={maxAttachmentMotion,appearanceChanged,maxTintError,meshes:layers.filter(l=>l.mesh).length,deformSamples};
  if(reference){
    result.sourceBones=Object.keys(reference[0].world).length;
    if(result.sourceBones)result.maxBoneError=maxBoneError;
    if(result.meshes)result.maxMeshError=maxMeshError;
  }
  return result;
}

let rig;
if(manifest.mode==='frames') checkFrames(manifest.frames);
else rig=checkRig();
console.log(JSON.stringify({sdk:'4.2.22',mode:manifest.mode,duration:clip.duration,bones:sk.bones.length,
  slots:sk.slots.length,pages:texture.pages.length,regions:texture.regions.length,samples,...rig}));
