import {base} from './test_cubism_channel_fixture.mjs';
import {documentSession} from './model.mjs';
import {createInstance,loadModel} from './web-runtime.mjs';

export function presets(){
  const s=base({brow:1});
  s.dispatch({op:'batch',commands:[
    {op:'expression-set',id:'lift',label:'提眉',values:{brow:.8}},
    {op:'motion-clip',id:'wave',label:'停留',duration:1,tracks:{brow:[[0,.8,'linear'],[1,.8]]}},
    {op:'expression-set',id:'answer',label:'应声',values:{brow:.1}},
    {op:'motion-key',clip:'answer',name:'brow',time:0,value:.1,curve:[.25,.2,.7,1.06]},
    {op:'motion-key',clip:'answer',name:'brow',time:.5,value:.58,curve:'step'},
    {op:'motion-key',clip:'answer',name:'brow',time:1,value:.24},
    {op:'motion-event',clip:'answer',time:.5,id:'reply',name:'应声'}
  ]});
  return s;
}

// The archive contains reusable clips. The host timeline stays in its own project.
export function onStage(model,id,accent=false){
  const s=documentSession(JSON.parse(JSON.stringify(model)));
  s.dispatch({op:'motion-settings',duration:1,loop:false});
  s.dispatch({op:'motion-layer',id:'lead',clip:id,start:0,end:1,weight:.75,fadeIn:.5,fadeOut:.25,fadeCurve:'linear'});
  if(accent)s.dispatch({op:'motion-layer',id:'accent',clip:'answer',start:0,end:1,
    mode:'add',weight:.23,fadeIn:.35,fadeOut:.18,fadeCurve:'linear'});
  return s.model;
}

export function browSamples(model,id,accent=false){
  const actor=createInstance(loadModel(onStage(model,id,accent)));
  try{return Array.from({length:241},(_,i)=>actor.seek(i/240).pose.brow);}
  finally{actor.dispose();}
}
