import {blankProject} from './project-settings.mjs';
import {documentSession} from './model.mjs';
import {prepareImport} from './interop.mjs';
import {evaluateFrames} from './capture-timeline.mjs';
import {channelId} from './parameter-id.mjs';
import {exportAssets} from './cubism-assets.mjs';
import {readExchangeZip} from './cubism-files.mjs';

const parameter=Id=>({Target:'Parameter',Id});
const heading='ParamAngleX',ear='ParamEarring';
export const display={Version:3,Parameters:[heading,'ParamAngleY',ear].map(Id=>({Id,Name:Id,GroupId:'Head'})),
  ParameterGroups:[{Id:'Head',Name:'Head',GroupId:''}],Parts:[]};
const turn={Version:3,Meta:{Duration:2},Curves:[{...parameter(heading),Segments:[0,-30,0,1,30,0,2,-30]}]};
const ring={Version:3,Meta:{Fps:30},PhysicsSettings:[{Id:'Ring',
  Input:[{Source:parameter(heading),Type:'Angle',Weight:80,Reflect:false}],
  Normalization:{Angle:{Minimum:-30,Default:0,Maximum:30}},
  Vertices:[{Position:{X:0,Y:0},Radius:0,Delay:0,Mobility:0,Acceleration:0},
    {Position:{X:0,Y:8},Radius:8,Delay:.62,Acceleration:1.7,Mobility:.73}],
  Output:[{Destination:parameter(ear),Type:'Angle',VertexIndex:1,Scale:48,Weight:100,Reflect:false}]}]};

export function base(ranges={}){
  const s=documentSession(blankProject('earring',128,128));
  for(const [id,max] of Object.entries(ranges))s.dispatch({op:'param.set',id,value:{min:-max,max,default:0}});
  return s;
}

export function earring(){
  const s=base({yaw:1,swing:80});
  s.dispatch({op:'param.set',id:'pitch',value:{min:-1,max:1,default:.15,label:'Tilt',unit:'turn',repeat:true,timePrecision:'float32'}});
  const map={[ear]:'swing'};
  for(const [data,type] of [[display,'cdi3'],[turn,'motion3'],[ring,'physics3']])
    s.dispatch(prepareImport(s.model,'cubism-'+type,data,{map,id:'turn'}).command);
  return s;
}

export async function archive(model,options){
  return readExchangeZip((await exportAssets(model,options)).file);
}

export function reopen(assets,dest=base(),options){
  const {command,report}=prepareImport(dest.model,'cubism-model3',assets,options);
  dest.dispatch(command);
  return {dest,report};
}

export function response(model,channels=['yaw','pitch','swing']){
  const session=documentSession(structuredClone(model));
  session.dispatch({op:'batch',commands:[
    {op:'motion-settings',duration:2,loop:false},{op:'motion-layer',id:'run',clip:'turn',start:0,end:2}
  ]});
  const ids=channels.map(key=>channelId(session.model.rig.parameters,key));
  const times=Array.from({length:481},(_,i)=>({time:i/240}));
  return Array.from(evaluateFrames(session.model,times),({pose})=>ids.map(id=>pose[id]));
}
