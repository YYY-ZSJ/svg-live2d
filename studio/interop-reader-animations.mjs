// Optional local cross-check using a trusted 4.2 reader. No reader is bundled.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {ensembleScene,ensemblePlan,fired} from './test_interop_event_fixture.mjs';
import {readSleeve,slotFrame,openPulse} from './test_interop_slot_fixture.mjs';
import {sampleOrder} from './test_interop_order_fixture.mjs';
import {evaluateFrames} from './capture-timeline.mjs';
import {exportMixedSpine} from './interop-asset-spine-bake.mjs';
import {meshFrame} from './interop-reader-refine.mjs';
import {exportFormat} from './interop.mjs';

const core=vm.runInNewContext(fs.readFileSync(process.argv[2],'utf8')+'\nspine;', {console,performance});
const {model}=ensembleScene(),{data,report}=exportMixedSpine(model,ensemblePlan);
const {model:reopened,session}=openPulse(data);
const again=exportFormat(reopened,'spine-4.2').data;
session.dispatch({op:'motion-key',clip:'SpineClip.loop_2',name:'Spine.base.angle',time:.5,value:12});
const edited=exportFormat(reopened,'spine-4.2').data;
const origin=model.interop['spine-4.2'].origin,skin=model.rig.skins.find(s=>s.target==='spark03');
const order=sampleOrder(model),mesh=meshFrame(model,skin),events=fired(model);
const duration=model.animation.duration,options={bones:['base','arm'],deforms:true};
const grid=Array.from({length:duration*240+1},(_,i)=>({time:i/240}));
const poses=Array.from(evaluateFrames(model,grid,options),({time,pose,skeleton,deforms})=>({
  time,points:mesh(pose,skeleton,deforms[skin.id]),order:order(time)
}));

function verify(json,angle=-36){
  const read=(clip,seconds,skin='default')=>readSleeve(core,json,skin,origin,seconds,clip);
  const original=read('loop',1.5),native=read('loop_2',2);
  assert.equal(native(.5,-1).angle,angle);
  assert.equal(native(1,-1).angle,16);
  assert.equal(original(.5,-1).sleeve,'other');
  assert.ok(original(.25,-1).vertices.length>0);
  let maxError=0,vertices=0,samples=0;
  for(const {name} of json.skins){
    const external=read('take',duration,name),local=slotFrame(model,name==='special');
    const fired=[];
    let last=-1;
    for(const {time,points,order} of poses){
      const state=external(time,last),wanted=local(time);
      last=time;
      samples++;
      assert.equal(state.sleeve,wanted.sleeve);
      assert.equal(state.badge,wanted.badge);
      assert.deepEqual(state.order,order);
      fired.push(...state.events);
      if(!state.sleeve?.startsWith('spark'))continue;
      assert.equal(state.vertices.length,points.length*2);
      for(const [i,[x,y]] of points.entries()){
        maxError=Math.max(maxError,Math.hypot(x-state.vertices[2*i],y-state.vertices[2*i+1]));
        vertices++;
      }
    }
    assert.deepEqual(fired,events.map(e=>[e.name,e.payload.int]));
  }
  assert.ok(vertices&&maxError<.02,JSON.stringify({vertices,maxError}));
  return {clips:Object.keys(json.animations),angle,samples,vertices,maxError,eventsPerSkin:events.length};
}

console.log(JSON.stringify({renamed:report.renamed,boneError:report.bake.boneMaxError,
  first:verify(data),second:verify(again),edited:verify(edited,-12)},null,2));
