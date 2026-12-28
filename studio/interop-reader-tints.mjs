// Optional verification against an already installed, trusted Spine 4.2 reader.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {lanternScene,slotTint,tintOptions} from './test_interop_tint_fixture.mjs';
import {openPulse,slotFrame} from './test_interop_slot_fixture.mjs';
import {fired} from './test_interop_event_fixture.mjs';
import {sampleOrder} from './test_interop_order_fixture.mjs';
import {exportMixedSpine} from './interop-asset-spine-bake.mjs';
import {exportFormat} from './interop.mjs';
import {neighbor32} from './interop-spine-tracks.mjs';

const core=vm.runInNewContext(fs.readFileSync(process.argv[2],'utf8')+'\nspine;',{console,performance});
const loader={newRegionAttachment:(_,id,path)=>new core.RegionAttachment(id,path),
  newMeshAttachment:(_,id,path)=>new core.MeshAttachment(id,path)};
const {model}=lanternScene(),tint=slotTint(model),drawOrder=sampleOrder(model),events=fired(model);
const {data,report}=exportMixedSpine(model,tintOptions),round=openPulse(data).model;
const old=structuredClone(model);
old.animation.layers=old.animation.layers.filter(l=>!['dusk-in','reflection'].includes(l.id));
const direct=exportMixedSpine(old,tintOptions).data,edited=exportFormat(round,'spine-4.2').data;

function probes(){
  const points=new Set(Array.from({length:721},(_,i)=>i/240));
  const {slots,drawOrder,events}=data.animations.take;
  for(const {time} of [...drawOrder,...events,...Object.values(slots).flatMap(s=>Object.values(s).flat())])
    if(time>0&&time<3)for(const d of [-1,0,1])points.add(neighbor32(time,d));
  return [...points].sort((a,b)=>a-b);
}

function checkColor(slot,expected,stats){
  const {color:c,darkColor:d}=slot;
  const alpha=Math.abs(c.a-expected.alpha);
  const light=Math.max(Math.abs(c.r-expected.lightR),Math.abs(c.g-expected.lightG),Math.abs(c.b-expected.lightB));
  const dark=Math.max(Math.abs((d?.r??0)-expected.darkR),Math.abs((d?.g??0)-expected.darkG),Math.abs((d?.b??0)-expected.darkB));
  stats.samples++;
  if(!slot.getAttachment())stats.hidden++;
  if(!expected.alpha)stats.zeroAlpha++;
  if(Math.max(light,dark)>1/255||alpha>1/1024)stats.over++;
  for(const [name,v] of Object.entries({light,dark,alpha}))stats[name]=Math.max(stats[name],v);
}

function verify(json,continuous=true,baseline=false){
  const parsed=new core.SkeletonJson(loader).readSkeletonData(JSON.parse(JSON.stringify(json)));
  const motion=parsed.findAnimation('take'),skeleton=new core.Skeleton(parsed);
  assert.equal(motion.duration,3);
  const stats={samples:0,hidden:0,zeroAlpha:0,over:0,light:0,dark:0,alpha:0,events:0,attachmentMismatch:0,orderMismatch:0};
  const times=probes();
  for(const {name} of json.skins){
    skeleton.setSkinByName(name);skeleton.setToSetupPose();
    const frame=slotFrame(model,name==='special');
    let last=-1;
    for(const t of times){
      const hits=[],visible=frame(t);
      if(!continuous)skeleton.setToSetupPose();
      motion.apply(skeleton,last,t,false,hits,1,core.MixBlend.replace,core.MixDirection.mixIn);
      for(const slot of skeleton.slots){
        const id=slot.data.name;
        if(visible[id]!== (slot.getAttachment()?.path??null))stats.attachmentMismatch++;
        checkColor(slot,tint(t,id),stats);
      }
      if(Array.from(skeleton.drawOrder,s=>s.data.name).join()!==drawOrder(t).join())stats.orderMismatch++;
      assert.deepEqual(hits.map(h=>[h.time,h.data.name,h.intValue]),
        events.filter(e=>e.at>last&&e.at<=t).map(e=>[e.at,e.name,e.payload.int]));
      stats.events+=hits.length;
      if(continuous)last=t;
    }
  }
  assert.equal(stats.over>0,baseline,JSON.stringify(stats));
  assert.ok(stats.hidden>0&&stats.zeroAlpha>0);
  assert.equal(stats.attachmentMismatch+stats.orderMismatch,0,JSON.stringify(stats));
  return stats;
}

console.log(JSON.stringify({bake:report.bake,direct:verify(direct,true,true),mixed:verify(data),
  seek:verify(data,false),reopened:verify(edited)},null,2));
