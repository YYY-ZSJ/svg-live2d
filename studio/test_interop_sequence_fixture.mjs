import {meshFixture} from './test_interop_mesh_fixture.mjs';
import {blankProject} from './project-settings.mjs';
import {documentSession} from './model.mjs';
import {prepareImport} from './interop.mjs';

export const modes=['hold','loop','pingpong','once','onceReverse','loopReverse','pingpongReverse'];
export function sequenceFixture(isMesh=true){
  const {data:sample}=meshFixture();
  const src=sample.skins[0].attachments.sleeve.band;
  const source=isMesh?src:{width:80,height:40};
  const band={...source,path:'spark',sequence:{count:4,digits:2,start:2,setup:1}};
  const skin={name:'default',attachments:{sleeve:{band,other:{width:80,height:40}}}};
  const keys=[{time:.375,name:'other'},{time:.625,name:'band'},{time:1,name:null},{time:1.125,name:'band'}];
  const animations=Object.fromEntries(modes.map(mode=>{
    const sequence=[{time:.125,index:1,mode,delay:.125},{time:.75,index:2,mode},{time:1.5,index:3,mode:'hold'}];
    const deform=isMesh?sample.animations.swing.attachments.default.sleeve.band.deform:null;
    return [mode,{bones:sample.animations.swing.bones,slots:{sleeve:{attachment:keys}},
      attachments:{default:{sleeve:{band:{sequence,...deform&&{deform}}}}}}];
  }));
  const data={skeleton:sample.skeleton,bones:sample.bones,slots:sample.slots,skins:[skin],animations};
  const model=blankProject('脉冲 · 共享帧',180,140);
  const targets=['spark02','spark03','spark04','spark05','other'],meshBounds={};
  for(const id of targets){
    model.source.svg.push(['rect',{id,width:'80',height:'40'}]);
    meshBounds[id]=[0,0,80,40];
  }
  return {model,data,options:{animation:false,meshBounds,attachments:{sleeve:{band:'spark03',band02:'spark02',band04:'spark04',band05:'spark05'}}}};
}
export function importSequence({model,data,options}){
  const {command,report}=prepareImport(model,'spine-4.2',data,options);
  const session=documentSession(model);
  session.dispatch(command);
  return {model,session,report};
}

export function linkedSequence(){
  const item=sequenceFixture(),parts=item.data.skins[0].attachments.sleeve;
  const {band}=parts;
  parts.owner={...band,path:'alone'};
  delete parts.owner.sequence;
  parts.band={type:'linkedmesh',parent:'owner',path:band.path,timelines:false,width:80,height:40,sequence:band.sequence};
  item.model.source.svg.push(['rect',{id:'owner',width:'80',height:'40'}]);
  item.options.meshBounds.owner=[0,0,80,40];
  return item;
}
