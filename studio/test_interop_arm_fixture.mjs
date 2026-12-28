import assert from 'node:assert/strict';
import {fixture,weightedPath} from './test_interop_path_fixture.mjs';
import {prepareImport} from './interop.mjs';
import {documentSession} from './model.mjs';
import {blankProject} from './project-settings.mjs';
import {meshFrame} from './interop-reader-refine.mjs';
import {evaluateFrames} from './capture-timeline.mjs';
import {exportMixedSpine} from './interop-asset-spine-bake.mjs';
import {meshFixture} from './test_interop_mesh_fixture.mjs';
import {importSequence} from './test_interop_sequence_fixture.mjs';

export function line(keys,kind='bone',channel='angle',layer={}){
  const model=blankProject('arm',160,120),session=documentSession(model);
  const value={id:'root',x:0,y:0,angle:0,length:40};
  session.dispatch({op:'batch',commands:[
    {op:'motion-settings',duration:1,loop:false},{op:'skeleton.set',value},
    {op:'motion-clip',id:'angle',duration:1,tracks:{},propertyTracks:[{id:'drive',target:'root',kind,channel,keys}]},
    {op:'motion-layer',id:'dial',clip:'angle',...layer}
  ]});
  return {model,session};
}

export function belt(weighted=false){
  const data=weighted?weightedPath(fixture()):fixture();
  const model=blankProject('rail',320,216);
  const {command}=prepareImport(model,'spine-4.2',data,{origin:[160,108],animation:'slide'});
  documentSession(model).dispatch(command);
  return model;
}

export function tail(){
  const {model}=line([[0,0],[.5,22],[1,-9]]);
  model.rig.bones.push({id:'tip',x:40,y:0,angle:0,length:18,parent:'root'});
  model.rig.constraints=[{id:'lag',type:'physics',bone:'tip',frequency:2.8,damping:.7,inertia:.45,
    xMix:.1,yMix:.05,angleMix:.84,scaleXMix:.12,scaleYMix:.09,shearMix:.15}];
  documentSession(model);
  return model;
}

export function follower(){
  const m=blankProject('follower',160,120),session=documentSession(m);
  session.dispatch({op:'batch',commands:[
    {op:'motion-settings',duration:1,loop:false},
    ...['root','upper','tag'].map((id,i)=>({op:'skeleton.set',value:{id,x:i*10,y:0,angle:0,length:24,...i&&{parent:'root'}}})),
    {op:'property-set',id:'late',value:{kind:'final',channel:'local',target:'upper',keys:[[0,[10,0,0,1,1,0]],[1,[10,0,80,1,1,0]]]}}
  ]});
  m.rig.constraints=[{id:'follow',type:'copy',from:'upper',space:'world',bones:['tag'],
    mixes:{angle:.75,x:0,y:0,scaleX:0,scaleY:0,shear:0}}];
  documentSession(m);
  return m;
}

export function wideScale(){
  return line([[0,[0,0,0,.25,1,0]],[1,[0,0,0,4,1,0]]],'final','local').model;
}

export const armSpec={animation:'take',bake:{bones:['arm'],deforms:true,events:true,
  tolerance:.0002,boneTolerance:.01,snapSteps:true}};
export function armFixture(){
  const f=meshFixture();
  const {swing}=f.data.animations;
  swing.events[0].time=.375;
  const trim=swing.attachments.special.sleeve.band.deform;
  trim[0].time=.125;trim[1].time=.5;
  f.data.bones.push({name:'aim',parent:'base',x:68,y:25,length:8});
  Object.assign(f.data.bones[1],{scaleX:1.15,scaleY:.84,shearY:8});
  f.data.ik=[{name:'reach',bones:['arm'],target:'aim',mix:.48}];
  return f;
}
export function openArm(data){
  const f=armFixture();
  f.data=JSON.parse(JSON.stringify(data));f.options.animation='take';
  const source=importSequence(f);
  assert.deepEqual(source.report.losses,[]);
  return source;
}
export function armFrames(model,times){
  const skins=model.rig.skins.map(s=>[s,meshFrame(model,s)]);
  const input=times.map(time=>({time})),bones=['base','arm','aim'];
  return Array.from(evaluateFrames(model,input,{bones,deforms:true}),({time,pose,skeleton,deforms})=>{
    const vertices=Object.fromEntries(skins.map(([s,mesh])=>[s.target,mesh(pose,skeleton,deforms[s.id])]));
    return {time,vertices,world:Object.fromEntries(skeleton.world)};
  });
}

export function directArm(model){
  const {bones,boneTolerance,...bake}=armSpec.bake;
  return exportMixedSpine(model,{...armSpec,bake}).data;
}

export function armScene(){
  const source=importSequence(armFixture()),{session}=source;
  assert.deepEqual(source.report.losses,[]);
  const bone=(channel,a,b,c,kind='bone')=>({id:'arm-'+channel,kind,target:'arm',channel,
    keys:[[0,a],[.375,b],[.75,c]]});
  session.dispatch({op:'batch',commands:[
    {op:'motion-settings',duration:3,loop:false},
    {op:'track',name:'Spine.base.x',keys:[[0,0,'linear'],[1.25,12,'linear'],[3,0]]},
    {op:'track',name:'Spine.arm.angle',keys:[[0,0],[1.25,-28],[3,0]]},
    {op:'property-set',id:'goal',value:{kind:'bone',channel:'y',target:'aim',keys:[[0,-25],[1.25,5],[3,-25]]}},
    {op:'property-set',id:'posture',value:bone('angle',0,18,-4)},
    {op:'motion-layer',id:'swing',clip:'SpineClip.swing',weight:.72,loop:true},
    {op:'motion-clip',id:'arc',duration:.75,tracks:{},propertyTracks:[
      bone('angle',0,-16,0),bone('y',0,8,0),bone('scaleX',1.15,1.56,1.15),
      bone('scaleY',.83,.52,.83),bone('shearY',0,-16,0,'projection')]},
    {op:'motion-layer',id:'echo',clip:'arc',start:.125,end:2.375,rate:-2,offset:.75,loop:true,
      fadeIn:.125,fadeOut:.25,fadeCurve:'sine',mode:'add',weight:.65}
  ]});
  return source;
}
