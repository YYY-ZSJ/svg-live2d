// Independent local reader. Pass a trusted 4.2 IIFE, never an asset script.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {exportFormat} from './interop.mjs';
import {curveScene,curveFixture} from './test_interop_curve_fixture.mjs';

const core=vm.runInNewContext(fs.readFileSync(process.argv[2],'utf8')+'\nspine;',{console,performance});
const format='spine-4.2',json=v=>JSON.parse(JSON.stringify(v)),write=model=>exportFormat(model,format);
const raw=curveFixture(),{model}=curveScene(raw),prior=json(model);
delete prior.interop[format].boneCurves;
const old=write(prior).data,first=write(model),opened=curveScene(first.data),second=write(opened.model);
opened.session.dispatch({op:'motion-key',name:'Spine.base.angle',time:.2425,value:-12});
const edited=write(opened.model);
assert.equal(edited.report.curveEdits,1);
assert.equal(first.report.boneCurves,9);
assert.equal(second.report.boneCurves,9);

function player(source,clip,layer=false){
  const data=new core.SkeletonJson({}).readSkeletonData(json(source));
  const skeleton=new core.Skeleton(data),animation=data.findAnimation(clip);
  assert.equal(animation.duration,1);
  return time=>{
    skeleton.setToSetupPose();
    // Known lower-layer translation at every probe. Before the upper clip's
    // delayed translation starts, MixBlend.replace must keep both values.
    if(layer){
      skeleton.bones[0].x+=11;
      skeleton.bones[0].y-=3;
    }
    animation.apply(skeleton,-1,time,false,[],1,core.MixBlend.replace,core.MixDirection.mixIn);
    skeleton.updateWorldTransform(core.Physics?.update);
    return skeleton.bones;
  };
}

function compare(source,clip,from=0,through=240,layer=false){
  const a=player(raw,clip,layer),b=player(source,clip,layer);
  let axis=0,point=0,worst=0;
  for(let i=from;i<=through;i++){
    const time=i/240,left=a(time),right=b(time);
    assert.equal(right.length,left.length);
    for(let j=0;j<left.length;j++){
      const l=left[j],r=right[j];
      assert.equal(l.data.name,r.data.name);
      for(const k of ['a','b','c','d'])axis=Math.max(axis,Math.abs(l[k]-r[k]));
      for(const length of [0,l.data.length]){
        const distance=Math.hypot(l.worldX-r.worldX+(l.a-r.a)*length,l.worldY-r.worldY+(l.c-r.c)*length);
        if(distance>point){point=distance;worst=time;}
      }
    }
  }
  return {samples:through-from+1,axis,point,worst};
}
function confirm(source){
  const swipe=compare(source,'swipe'),shelf=compare(source,'shelf/return');
  for(const pose of [swipe,shelf])assert.ok(pose.axis<.0001&&pose.point<.001,JSON.stringify(pose));
  return {swipe,shelf};
}
const at=player(edited.data,'swipe')(.2425)[0].rotation;
const front=compare(edited.data,'swipe',0,119),back=compare(edited.data,'swipe',120),shelf=compare(edited.data,'shelf/return');
assert.ok(Math.abs(at-20)<.0001&&front.point>1);
assert.ok(back.point<.001&&shelf.point<.001);
const mixed=source=>compare(source,'swipe',0,240,true);
const layer={old:mixed(old),first:mixed(first.data),second:mixed(second.data)};
assert.ok(layer.old.point>11&&layer.first.point<.001&&layer.second.point<.001,JSON.stringify(layer));
console.log(JSON.stringify({old:confirm(old),first:confirm(first.data),second:confirm(second.data),layer,
  edited:{front,back,shelf,rotationWithSetup:at}},null,2));
