import {blankProject} from './project-settings.mjs';
import {documentSession} from './model.mjs';
import {outlineKey} from './outline-edit.mjs';
import {pathSegments} from './path-data.mjs';

export const browPath='M5 5 C12 11 32 7 45 5';
const parameter=id=>({op:'param.set',id,value:{min:0,max:1,default:0}});
const clip=(id,name)=>({op:'motion-clip',id,duration:1,tracks:{[name]:[[0,0,'linear'],[1,1]]}});

export function ink(model){
  model.source.svg.push(['path',{id:'ink',d:browPath,fill:'none',stroke:'#294062'}]);
  return documentSession(model);
}

export function bend(s,parameter){
  s.dispatch(outlineKey(s.model.rig,'ink',pathSegments(browPath),[{ref:[1,'c1'],by:[0,-8]}],{parameter,at:1}));
}

export function eyebrow(){
  const s=ink(blankProject('Ink',100,100));
  s.dispatch({op:'batch',commands:[
    {op:'motion-settings',duration:1,loop:false},parameter('rise'),parameter('look'),
    {op:'skeleton.set',value:{id:'root',x:0,y:0,length:40,angle:0,drivers:{x:[{parameter:'look',gain:6,rest:0}],angle:[{parameter:'rise',gain:10,rest:0}]}}},
    clip('lift','rise'),clip('away','look')
  ]});
  bend(s,'rise');
  return s;
}

export function linked(bone=true){
  const s=eyebrow();
  s.dispatch({op:'batch',commands:[
    parameter('aim'),parameter('dial'),
    {op:'driver.set',source:'aim',target:'dial',keys:[[0,0],[1,1]]},
    {op:'driver.set',source:'look',target:'aim',keys:[[0,0],[1,1]]},
    {op:'skeleton.set',value:{...s.model.rig.bones[0],drivers:{angle:[{parameter:'dial',gain:10,rest:0}]}}},
    clip('mixed','rise'),
    {op:'slider.set',value:{id:'brow',clip:'mixed',...(bone?{bone:'root',channel:'angle',range:[0,10]}:{parameter:'dial',range:[0,1]})}},
    {op:'motion-layer',id:'cue',clip:'away'}
  ]});
  return s;
}
