import {documentSession} from './model.mjs';
import {blankProject} from './project-settings.mjs';

export const turn={id:'turn',kind:'bone',target:'root',channel:'angle',
  keys:[[0,0,[1/3,0,2/3,1]],[.5,40]]};
export const hit={id:'SpineEvent.0.hit',time:.25,name:'hit',payload:{int:7}};

export const stillPose={skeleton:{spine:'4.2.22'},bones:[{name:'root',length:40}],events:{tick:{}},
    animations:{take:{bones:{root:{rotate:[{value:-20}]}}},cue:{events:[{name:'tick'}]}}};

export function tailScene(){
  const model=blankProject('停住再转',160,120),session=documentSession(model);
  session.dispatch({op:'batch',commands:[
    {op:'motion-settings',duration:1.25,loop:true},
    {op:'skeleton.set',value:{id:'root',x:0,y:0,length:40,angle:0}},
    {op:'property-set',id:turn.id,value:structuredClone(turn)},
    {op:'motion-event',...structuredClone(hit)},
    {op:'motion-clip',id:'held',duration:1.25,tracks:{},events:[structuredClone(hit)],propertyTracks:[structuredClone(turn)]},
    {op:'motion-clip',id:'tick',duration:1.24,tracks:{},propertyTracks:[{...turn,keys:[[0,0,'step'],[.5,40]]}]}
  ]});
  return {model,session};
}
