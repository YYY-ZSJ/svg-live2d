// Offline cross-check. The optional Spine reader is a trusted local path.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {cueScene,fired} from './test_interop_event_fixture.mjs';
import {openPulse} from './test_interop_slot_fixture.mjs';
import {exportMixedSpine} from './interop-asset-spine-bake.mjs';
import {exportFormat} from './interop.mjs';
import {neighbor32} from './interop-spine-tracks.mjs';
import {motionEventsBetween} from './motion-events.mjs';

const core=vm.runInNewContext(fs.readFileSync(process.argv[2],'utf8')+'\nspine;', {console,performance});
const loader={newRegionAttachment:(_,id,path)=>new core.RegionAttachment(id,path),
  newMeshAttachment:(_,id,path)=>new core.MeshAttachment(id,path)};
function reader(json,clip='take'){
  const parsed=new core.SkeletonJson(loader).readSkeletonData(JSON.parse(JSON.stringify(json)));
  const animation=parsed.findAnimation(clip),skeleton=new core.Skeleton(parsed);
  assert.equal(animation.duration,clip==='beat'?1:3);
  return (last,t,loop=false)=>{
    const hits=[];
    animation.apply(skeleton,last,t,loop,hits,1,core.MixBlend.replace,core.MixDirection.mixIn);
    return hits.map(e=>({at:e.time,name:e.data.name,payload:{int:e.intValue,float:e.floatValue,string:e.stringValue,
      ...e.data.audioPath&&{audio:e.data.audioPath,volume:e.volume,balance:e.balance}}}));
  };
}
const {model}=cueScene(),fromStudio=({at,name,payload})=>({at,name,payload});
const source=fired(model).map(fromStudio);
const bake={slots:true,orders:true,deforms:true,tolerance:.0002,snapSteps:true};
const before=exportMixedSpine(model,{animation:'take',bake}).data;
const {data,report}=exportMixedSpine(model,{animation:'take',bake:{...bake,events:true}});
const reopened=openPulse(data).model,rewritten=exportFormat(reopened,'spine-4.2').data;
const old=reader(before)(-1,3);
assert.deepEqual(old,source.filter(e=>e.payload.int===3));

function verify(json){
  const read=reader(json),all=read(-1,3);
  assert.deepEqual(all,source);
  const beat=model.animation.clips.find(c=>c.id==='beat');
  const original=beat.events.map(({time:at,name,payload})=>({at,name,payload}));
  assert.deepEqual(reader(json,'beat')(-1,1),original);
  const points=new Set(Array.from({length:721},(_,i)=>i/120));
  for(const {at} of source)for(const d of [0,3])if(at+d>0&&at+d<6){
    for(const step of [-1,0,1])points.add(neighbor32(at+d,step));
  }
  let last=-1,events=0;
  for(const t of [...points].sort((a,b)=>a-b)){
    const ref=motionEventsBetween(model,Math.max(0,last),t,{includeStart:last<0}).map(fromStudio);
    const external=read(last,t,true);
    assert.deepEqual(external,ref,'主轴 '+t);
    last=t;events+=external.length;
  }
  return {single:all.length,original:original.length,frames:points.size,events,
    simultaneous:all.filter(e=>e.at===.375).map(e=>e.payload.int),
    audio:all.filter(e=>e.payload.audio).length,mismatch:0};
}

function decimals(){
  const {model,session}=cueScene();
  for(const [i,time] of [.3,.1+.2,.7].entries())session.dispatch({op:'motion-event',time,
    id:'fraction'+i,name:'fraction',payload:{int:i,float:.125,string:'probe'}});
  const {data,report}=exportMixedSpine(model,{animation:'take',bake:{events:true,snapSteps:true}});
  const ref=fired(model).map(e=>({...fromStudio(e),at:Math.fround(e.at)})),read=reader(data);
  assert.deepEqual(read(-1,3),ref);
  for(const at of [.3,.7]){
    const t=Math.fround(at);
    for(const probe of [neighbor32(t,-1),at,t,neighbor32(t,1)])
      assert.deepEqual(read(-1,probe),ref.filter(e=>e.at<=probe));
  }
  const {eventSnapped,eventEarlier,eventMaxShift}=report.bake;
  return {single:ref.length,eventSnapped,eventEarlier,eventMaxShift,probes:8,mismatch:0};
}

console.log(JSON.stringify({bake:report.bake,expected:source.length,withoutEvents:old.length,
  mixed:verify(data),reopened:verify(rewritten),fractional:decimals()},null,2));
