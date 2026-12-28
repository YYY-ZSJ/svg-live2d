import {blankProject} from './project-settings.mjs';
import {documentSession} from './model.mjs';
import {prepareImport} from './interop.mjs';

export function meshFixture(){
  const model=blankProject('初晴 · 双层护腕',180,140);
  for(const [id,color] of [['blue','#397baf'],['gold','#e09338']]){
    model.source.svg.push(['g',{id,transform:'translate(50 50) scale(2)'},
      ['rect',{width:'40',height:'20',rx:'3',fill:color}],
      ['path',{d:'M5 4H35L28 16H12Z',fill:'#f9e1aa'}],
      ['circle',{cx:'20',cy:'10',r:'5',fill:color}]]);
  }
  const shape={type:'mesh',width:80,height:40,hull:4,uvs:[0,0,0,1,1,1,1,0],triangles:[0,1,2,2,3,0]};
  const weighted={...shape,path:'blue',vertices:[1,0,0,20,1, 1,0,0,-20,1, 2,0,75,-19,.5,1,45,-21,.5, 1,1,40,20,1]};
  const unweighted={...shape,path:'gold',vertices:[0,20,0,-20,80,-20,80,20]};
  const key={time:.4,offset:4,vertices:[4,0,0,-10],curve:[.56,.2,.8,.85]};
  const attachments={default:{sleeve:{band:{deform:[{},key,{time:1}]}}},
    special:{sleeve:{band:{deform:[{time:.15,curve:'stepped'},{time:.4,offset:1,vertices:[-3,0,5]},{time:1}]}}}};
  const data={skeleton:{spine:'4.2.22'},bones:[{name:'base',length:40},{name:'arm',parent:'base',x:40,length:40}],
    slots:[{name:'sleeve',bone:'base',attachment:'band'}],
    skins:[{name:'default',attachments:{sleeve:{band:weighted}}},{name:'special',attachments:{sleeve:{band:unweighted}}}],
    events:{hit:{int:5}},animations:{
      swing:{bones:{arm:{rotate:[{},{time:.4,value:56},{time:1,value:-18}]}},attachments,events:[{time:.4,name:'hit',int:7}]},
      step:{bones:{base:{translate:[{},{time:.5,x:14,y:-7},{time:1}]}}},
      ripple:{attachments:structuredClone(attachments)}
    }};
  const options={origin:[50,70],animation:false,attachments:{sleeve:{band:'blue'}},
    skinAttachments:{special:{sleeve:{band:'gold'}}},meshBounds:{blue:[0,0,40,20],gold:[0,0,40,20]}};
  return {model,data,options};
}
export function importedMesh(animation=false){
  const {model,data,options}=meshFixture(),session=documentSession(model);
  const {command,report}=prepareImport(model,'spine-4.2',data,{...options,animation});
  session.dispatch(command);
  return {model,data,session,report};
}

export function linkedFixture(){
  const {model,data,options}=meshFixture();
  const shape=data.skins[1].attachments.sleeve;
  shape.band={type:'linkedmesh',path:'gold',parent:'band',timelines:false,width:160,height:80};
  options.meshBounds.gold=[0,0,80,40];
  const art=model.source.svg.find(n=>n[1]?.id==='gold');
  art[1].transform='translate(5 8)';art.push(['rect',{width:'80',height:'40',fill:'#dc8823'}]);
  model.source.svg.push(['rect',{id:'jade',width:'40',height:'20',fill:'#46bcab'}]);
  options.skinAttachments.jade={sleeve:{band:'jade'}};
  options.meshBounds.jade=[0,0,40,20];
  const jade={type:'mesh',path:'jade',parent:'band',skin:'default',width:80,height:40};
  data.skins.push({name:'jade',attachments:{sleeve:{band:jade}}});
  return {model,data,options};
}

export function importedLinks(animation=false){
  const {model,data,options}=linkedFixture(),session=documentSession(model);
  const {command,report}=prepareImport(model,'spine-4.2',data,{...options,animation});
  session.dispatch(command);
  return {model,data,session,report};
}
