import assert from 'node:assert/strict';
import {sequenceFixture,importSequence} from './test_interop_sequence_fixture.mjs';
import {bindSlots} from './modeling-outfits.mjs';
import {propertySampler} from './property-sampler.mjs';
import {sampleAuthoredMotion} from './motion-runtime.mjs';

// A linked four-frame sleeve and a native three-frame enamel badge. The
// alternate outfit uses the same badge name but a different actual drawing.
export function pulseFixture(){
  const fixture=sequenceFixture(),{model,data,options}=fixture;
  const colors=['#b5658c','#385993','#3b8a91','#694995','#50616a'];
  for(const [i,part] of model.source.svg.slice(2).entries())
    Object.assign(part[1],{rx:'8',transform:'translate(50 50)',fill:colors[i]});
  const badges={red:'#ee614c',mint:'#6fffa1',sky:'#70c5ff',silver:'#dedde5'};
  for(const [id,fill] of Object.entries(badges))
    model.source.svg.push(['circle',{id,cx:'86',cy:'68',r:'9',fill,stroke:'#28415c'}]);
  options.origin=[50,70];
  options.skinAttachments={special:{badge:{red:'silver'}}};
  const face={width:18,height:18,x:36,y:2};
  data.skins[0].attachments.sleeve.other.x=40;
  data.skins[0].attachments.badge={red:face,mint:face,sky:face};
  data.skins.push({name:'special',attachments:{badge:{red:{...face,path:'silver'}}}});
  data.slots.push({name:'badge',bone:'base',attachment:'red'});
  const {loop,pingpongReverse}=data.animations;
  delete loop.bones;
  const flip={drawOrder:[{time:.1875,offsets:[{slot:'badge',offset:-1}]},{time:.6875}]};
  data.animations={loop,pingpongReverse,flip};
  return fixture;
}

export function pulseScene(duration=3){
  const {model,session,report}=importSequence(pulseFixture());
  assert.deepEqual(report.losses,[]);
  const badge=model.rig.slots.find(s=>s.id==='badge');
  const sequence={frames:['red','mint','sky'],mode:'once',reverse:true,fps:4};
  const row=(target,a,b)=>({id:target,kind:'slot',target,channel:'attachment',keys:[[0,a],[.25,b]]});
  session.dispatch({op:'batch',commands:[
    {op:'motion-settings',duration,loop:false},
    {op:'slot.set',value:{...badge,sequence}},
    {op:'motion-layer',id:'spark',clip:'SpineClip.loop',loop:true},
    {op:'motion-layer',id:'turn',clip:'SpineClip.flip',end:1},
    {op:'motion-clip',id:'cover',duration:.5,tracks:{},propertyTracks:[
      row('sleeve',null,'other'),row('badge','mint',null)]},
    {op:'motion-layer',id:'veil',clip:'cover',start:.75,end:1.25,fadeIn:.125,fadeOut:.125},
    {op:'motion-event',id:'hit',name:'hit',time:.375,payload:{int:3}}
  ]});
  return {model,session};
}

export function openPulse(data){
  const f=pulseFixture();
  f.data=JSON.parse(JSON.stringify(data));
  f.options.animation='take';
  const obj=importSequence(f);
  assert.deepEqual(obj.report.losses,[]);
  return obj;
}

export function slotFrame(model,alternate=false){
  const rig={...model.rig,outfitStack:alternate?['SpineOutfit.special']:[]};
  const bind=bindSlots(rig),properties=propertySampler(model);
  const hidden=new Map((model.interop?.['spine-4.2']?.empty??[]).map(r=>[r.slot,r.choice]));
  return t=>{
    const {slots}=bind(sampleAuthoredMotion(model,t),properties(t).slots,t);
    return Object.fromEntries(rig.slots.map(s=>{
      const key=slots[s.id];
      return [s.id,key==null||hidden.get(s.id)===key?null:s.choices[key]];
    }));
  };
}

export function readSleeve(core,json,skin,[ox,oy],duration,animation){
  const loader={newRegionAttachment:(_,id,path)=>new core.RegionAttachment(id,path),
    newMeshAttachment:(_,id,path)=>new core.MeshAttachment(id,path)};
  const parsed=new core.SkeletonJson(loader).readSkeletonData(JSON.parse(JSON.stringify(json)));
  const s=new core.Skeleton(parsed),motion=parsed.findAnimation(animation);
  assert.equal(motion.duration,duration);
  s.setSkinByName(skin);s.setToSetupPose();
  return (t,last)=>{
    const hits=[],points=[];
    if(last===-1)s.setToSetupPose();
    motion.apply(s,last,t,false,hits,1,core.MixBlend.replace,core.MixDirection.mixIn);
    s.updateWorldTransform(core.Physics?.update);
    const sleeve=s.findSlot('sleeve'),item=sleeve.getAttachment(),badge=s.findSlot('badge').getAttachment();
    if(item instanceof core.MeshAttachment)item.computeWorldVertices(sleeve,0,item.worldVerticesLength,points,0,2);
    return {angle:s.findBone('base').rotation,sleeve:item?.path??null,badge:badge?.path??null,order:Array.from(s.drawOrder,o=>o.data.name),
      events:hits.map(e=>[e.data.name,e.intValue]),vertices:points.map((v,i)=>i%2?oy-v:ox+v)};
  };
}
