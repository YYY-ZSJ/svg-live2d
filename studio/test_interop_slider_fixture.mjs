import {blankProject} from './project-settings.mjs';
import {documentSession} from './model.mjs';
import {prepareImport} from './interop.mjs';

export const dialSpec={animation:'take',bake:{bones:true,events:true,snapSteps:true}};

// The wrist drives two parameter clips and one reversed property clip.
// Declaration order deliberately runs against their dependency order.
export function dial(){
  const model=blankProject('dial',160,120),session=documentSession(model);
  const turn=(target,keys)=>({id:target,kind:'bone',channel:'angle',target,keys});
  session.dispatch({op:'batch',commands:[
    {op:'motion-settings',duration:2,loop:false},
    ...['drive','flex'].map(id=>({op:'param.set',id,value:{min:0,max:1,default:0}})),
    ...['root','wrist','hand','tag'].map((id,i)=>({op:'skeleton.set',value:{
      id,x:i*10,y:0,angle:0,length:30,...i&&{parent:'root'}}})),
    {op:'property-set',id:'dial',value:turn('wrist',[[0,-60],[1,60],[2,-60]])},
    {op:'property-set',id:'tag',value:turn('tag',[[0,0],[2,16]])},
    {op:'motion-clip',id:'phase',duration:1,tracks:{drive:[[0,0,'linear'],[1,1]]}},
    {op:'motion-clip',id:'gain',duration:1,tracks:{flex:[[0,0,'linear'],[.4,.3,'linear'],[1,1]]}},
    {op:'motion-clip',id:'grip',duration:1,tracks:{},propertyTracks:[
      turn('hand',[[0,-10,'step'],[.28,40],[.62,16],[1,0]])],events:[{id:'click',time:.28,name:'click'}]},
    {op:'slider.set',value:{id:'hold',clip:'grip',parameter:'flex',range:[0,1],window:[1,0],mode:'add',mix:.8}},
    {op:'slider.set',value:{id:'pull',clip:'gain',parameter:'drive',range:[0,1]}},
    {op:'slider.set',value:{id:'turn',clip:'phase',bone:'wrist',channel:'angle',range:[-60,60]}},
    {op:'motion-clip',id:'echo',duration:.75,tracks:{},propertyTracks:[
      turn('hand',[[0,0],[.375,12],[.75,0]])],events:[{id:'tick',name:'tick',time:.25}]},
    {op:'motion-layer',id:'counter',clip:'echo',start:.125,end:1.875,rate:-2,offset:.75,loop:true,
      fadeIn:.125,fadeOut:.25,fadeCurve:'sine',mode:'add',weight:.65},
    {op:'motion-event',id:'cue',name:'cue',time:1}
  ]});
  return {model,session};
}

export function loopedDial(){
  const {model,session}=dial();
  session.dispatch({op:'batch',commands:[
    {op:'slider.set',value:{...model.rig.sliders[0],loop:true,range:[.2,.6]}},
    {op:'property-set',clip:'echo',id:'wrist',value:{kind:'bone',channel:'angle',target:'wrist',
      keys:[[0,0],[.375,15],[.75,0]]}}
  ]});
  return {model,session};
}

export function openDial(data){
  const model=blankProject('copy',160,120),session=documentSession(model);
  const {command,report}=prepareImport(model,'spine-4.2',JSON.parse(JSON.stringify(data)),{animation:'take'});
  session.dispatch(command);
  return {model,session,report};
}
