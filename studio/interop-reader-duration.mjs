// Optional off-line verification, only with a trusted local 4.2 IIFE.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {blankProject} from './project-settings.mjs';
import {documentSession} from './model.mjs';
import {prepareImport,exportFormat} from './interop.mjs';
import {motionEventsBetween} from './motion-events.mjs';
import {tailScene,stillPose} from './test_interop_tail_fixture.mjs';

const core=vm.runInNewContext(fs.readFileSync(process.argv[2],'utf8')+'\nspine;',{console,performance});
const format='spine-4.2',json=v=>JSON.parse(JSON.stringify(v));
const {model}=tailScene(),{data,report}=exportFormat(model,format,{animation:'take'});
const reopened=blankProject('停住再转',160,120),session=documentSession(reopened);
session.dispatch(prepareImport(reopened,format,json(data),{animation:'take'}).command);
const again=exportFormat(reopened,format).data;
session.dispatch({op:'motion-key',clip:'SpineClip.held',name:'Spine.root.angle',time:1.25,value:18});
const edited=exportFormat(reopened,format).data;

// Removing just the held pose reproduces the former 0.5 second action.
const cut=json(data);
cut.animations.held.bones.root.rotate.pop();
const read=source=>new core.SkeletonJson({}).readSkeletonData(json(source));
function player(parsed,id){
  const skeleton=new core.Skeleton(parsed),clip=parsed.findAnimation(id);
  return {duration:clip.duration,at(time,last=-1,loop=false){
    const events=[];
    clip.apply(skeleton,last,time,loop,events,1,core.MixBlend.replace,core.MixDirection.mixIn);
    return {angle:skeleton.findBone('root').rotation,events};
  }};
}
const old=read(cut),reference=player(old,'held');
const expected=motionEventsBetween(model,0,3.75).map(e=>e.elapsed);

function sample(parsed,id){
  const actor=player(parsed,id),hits=[];
  let last=-1,error=0;
  for(let i=0;i<=900;i++){
    const time=i/240,cur=actor.at(time,last,true);
    const local=time%1.25;
    for(const hit of cur.events){
      assert.deepEqual([hit.data.name,hit.intValue],['hit',7]);
      hits.push(time);
    }
    error=Math.max(error,Math.abs(cur.angle-reference.at(local).angle));
    last=time;
  }
  return {duration:actor.duration,hits,maxDegrees:error};
}

function verify(asset){
  const parsed=read(asset),take=sample(parsed,'take'),held=sample(parsed,'held');
  assert.deepEqual(take.hits,expected);
  assert.deepEqual(take,held);
  assert.equal(held.duration,1.25);
  assert.ok(held.maxDegrees<.0001);
  const tick=player(parsed,'tick'),wrap=tick.duration;
  assert.equal(wrap,Math.fround(1.24));
  const before=tick.at(1.24,-1,true).angle,on=tick.at(wrap,-1,true).angle;
  assert.equal(before,-40);
  assert.ok(on===0);
  return {take,held,wrap,before,on};
}
const changed=read(edited);
assert.equal(player(changed,'held').at(1.25).angle,-18);
assert.equal(player(changed,'take').at(1.25).angle,-40);
const prior=sample(old,'held');
assert.equal(prior.duration,.5);
assert.ok(prior.maxDegrees>=39.9&&prior.hits.length>expected.length);
const pose=blankProject('起势',160,120),editPose=documentSession(pose);
editPose.dispatch(prepareImport(pose,format,json(stillPose),{animation:'take'}).command);
const poseTimes=()=>read(exportFormat(pose,format).data).animations.map(a=>a.duration);
const original=Array.from(poseTimes());
assert.deepEqual(original,[0,0]);
editPose.dispatch({op:'motion-key',name:'Spine.root.angle',time:.35,value:15});
const updated=Array.from(poseTimes());
assert.deepEqual(updated,[1,0]);
console.log(JSON.stringify({samples:901,prior,expected,original,updated,first:verify(data),second:verify(again),
  tailHolds:report.tailHolds,terminalAngle:-18,unselectedAngle:-40},null,2));
