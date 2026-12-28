// Standalone verification against a trusted local Spine 4.2 reader. No SDK
// is loaded by the Studio commands or needed to create the sample.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {pulseScene,openPulse,slotFrame,readSleeve} from './test_interop_slot_fixture.mjs';
import {sampleOrder} from './test_interop_order_fixture.mjs';
import {exportMixedSpine} from './interop-asset-spine-bake.mjs';
import {exportFormat} from './interop.mjs';
import {neighbor32} from './interop-spine-tracks.mjs';
import {nativeMesh} from './interop-reader-refine.mjs';

const core=vm.runInNewContext(fs.readFileSync(process.argv[2],'utf8')+'\nspine;', {console,performance});
const animation='take',bake={orders:true,deforms:true,snapSteps:true,tolerance:.0002};
const {model:short}=pulseScene(2.5),{model}=pulseScene();
const baseline=exportMixedSpine(short,{animation,bake}).data;
const {data,report}=exportMixedSpine(model,{animation,bake:{...bake,slots:true}});
const reopened=openPulse(data).model,rewritten=exportFormat(reopened,'spine-4.2').data;

function points(duration){
  const times=new Set(Array.from({length:duration*960+1},(_,i)=>i/960));
  const {slots,drawOrder}=data.animations.take;
  for(const {time} of [...drawOrder,...Object.values(slots).flatMap(s=>s.attachment)])if(time>0&&time<duration)
    for(const t of [neighbor32(time,-1),time,neighbor32(time,1)])times.add(t);
  return [...times].sort((a,b)=>a-b);
}

function compare(source,json,{continuous=false,old=false}={}){
  const {duration}=source.animation,origin=source.interop['spine-4.2'].origin;
  const order=sampleOrder(source),times=points(duration);
  const mesh=nativeMesh(source,source.animation,source.rig.skins.find(s=>s.target==='spark03'));
  const summary={samples:0,sleeveMismatch:0,badgeMismatch:0,orderMismatch:0,eventMismatch:0,vertices:0,maxWorldError:0};
  for(const {name} of json.skins){
    const external=readSleeve(core,json,name,origin,duration,animation),local=slotFrame(source,name==='special');
    let last=-1;
    for(const t of times){
      const expected=local(t),frame=external(t,last);
      const hits=source.animation.events.filter(e=>last<e.time&&e.time<=t).map(e=>[e.name,e.payload.int]);
      summary.samples++;
      if(frame.sleeve!==expected.sleeve)summary.sleeveMismatch++;
      if(frame.badge!==expected.badge)summary.badgeMismatch++;
      if(frame.order.join()!==order(t).join())summary.orderMismatch++;
      if(JSON.stringify(frame.events)!==JSON.stringify(hits))summary.eventMismatch++;
      if(continuous)last=t;
      if(frame.sleeve!==expected.sleeve||!expected.sleeve?.startsWith('spark'))continue;
      const vertices=mesh(t);
      assert.equal(frame.vertices.length,vertices.length*2);
      for(const [i,[x,y]] of vertices.entries()){
        const error=Math.hypot(x-frame.vertices[2*i],y-frame.vertices[2*i+1]);
        summary.maxWorldError=Math.max(summary.maxWorldError,error);
        summary.vertices++;
      }
    }
  }
  for(const key of ['sleeveMismatch','badgeMismatch'])assert.equal(summary[key]>0,old,JSON.stringify(summary));
  assert.equal(summary.eventMismatch+summary.orderMismatch,0,JSON.stringify(summary));
  assert.ok(summary.vertices>0&&summary.maxWorldError<.0004,JSON.stringify(summary));
  return summary;
}

console.log(JSON.stringify({bake:report.bake,skins:data.skins.map(s=>s.name),
  withoutSlots:compare(short,baseline,{old:true}),mixed:compare(model,data),
  continuous:compare(model,data,{continuous:true}),reopened:compare(model,rewritten)},null,2));
