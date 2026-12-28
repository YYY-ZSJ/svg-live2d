import {base,earring} from './test_cubism_channel_fixture.mjs';
import {prepareImport} from './interop.mjs';
import {exportAssets} from './cubism-assets.mjs';
import {storedPackage} from './stored-package.mjs';
import {sequenceZip} from './export-zip.mjs';
import {createInstance,loadModel} from './web-runtime.mjs';
import {documentSession} from './model.mjs';

export function glance(){
  const s=base({yaw:1,pitch:1}),id='glance';
  const data={Type:'Live2D Expression',FadeInTime:0,FadeOutTime:0,Parameters:[
    {Id:'ParamAngleX',Value:9,Blend:'Add'},{Id:'ParamAngleY',Value:3,Blend:'Overwrite'}]};
  s.dispatch(prepareImport(s.model,'cubism-exp3',data,{id,duration:1}).command);
  const yaw=[[0,.3,'linear'],[.2,.1,[.18,.37,.72,.84]],[.8,.7,'step'],[1,.4,'linear']];
  for(const [time,value,curve] of yaw)
    s.dispatch({op:'motion-key',name:'yaw',clip:id,time,value,curve});
  s.dispatch({op:'motion-key',name:'pitch',clip:id,time:.4,value:-.3,curve:'step'});
  return s;
}

// Simulate an external edit without touching the Studio manifest.
// Rebuild the tiny fixture archive with the normal CRCs.
async function reviseFile(file,path,apply,others=[]){
  const read=await storedPackage(file),zip=sequenceZip();
  const data=JSON.parse(await (await read(path)).text());
  apply(data);
  for(const name of ['assets.json','parameters.json','display.cdi3.json','report.json',...others])
    await zip.add(name,await read(name));
  await zip.add(path,new Blob([JSON.stringify(data)]));
  return zip.finish();
}

export async function revisedExpression(edit={Value:12}){
  const {file}=await exportAssets(glance().model,{time:.5});
  return reviseFile(file,'expressions/1.exp3.json',data=>Object.assign(data.Parameters[0],edit));
}

export function earringPair(){
  const s=earring();
  s.dispatch({op:'param.set',id:'charm',value:{min:-80,max:80,default:0}});
  const value=structuredClone(s.model.rig.pendulums[0]);
  Object.assign(value,{id:'Charm',initial:'cycle',warmup:.4,wind:[13,-8],gravity:[8,18],mixParameter:'pitch'});
  Object.assign(value.segments[0],{rest:14,limit:23,inertia:.17});
  value.segments[0].outputs[0].output='charm';
  value.inputs[0].center=.22;
  s.dispatch({op:'pendulum.set',value});
  return s;
}

export async function revisedPhysics(){
  const {file}=await exportAssets(earringPair().model);
  return reviseFile(file,'dynamics.physics3.json',data=>{
    data.PhysicsSettings[0].Output[0].Scale=12;
  },['motions/1.motion3.json']);
}

export function sampleGlance(model){
  const s=documentSession(JSON.parse(JSON.stringify(model)));
  s.dispatch({op:'motion-settings',duration:1,loop:false});
  s.dispatch({op:'motion-layer',id:'lead',clip:'glance',start:0,end:1});
  const actor=createInstance(loadModel(s.model));
  try{return Array.from({length:241},(_,i)=>actor.seek(i/240).pose);}
  finally{actor.dispose();}
}
