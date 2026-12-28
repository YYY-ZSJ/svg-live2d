import {cueScene} from './test_interop_event_fixture.mjs';
import {propertySampler} from './property-sampler.mjs';
import {neutralTint} from './slot-tint.mjs';

export const tintOptions={animation:'take',bake:{slots:true,events:true,orders:true,deforms:true,tolerance:.0002,snapSteps:true}};
export const colorRow=(target,channel,keys)=>({id:target+'-'+channel,kind:'tint',target,channel,keys});

export function lanternScene(){
  const source=cueScene(),{model,session}=source;
  const badge=model.rig.slots.find(s=>s.id==='badge');
  const light=colorRow('badge','lightR',[[0,.92],[1.25,.56],[3,.92]]);
  session.dispatch({op:'batch',commands:[
    {op:'slot.set',value:{...badge,tint:{lightR:.8,lightG:.72,darkG:.11,alpha:.93}}},
    {op:'property-set',id:light.id,value:light},
    {op:'motion-clip',id:'dusk',duration:1,tracks:{},propertyTracks:[
      colorRow('badge','darkR',[[0,.08,'step'],[.375,.88],[.75,.3],[1,.08]]),
      colorRow('badge','lightB',[[0,.9,'smooth'],[.5,.1,'smooth'],[1,.9]]),
      colorRow('badge','alpha',[[0,1],[.375,.1],[.5625,0],[1,1]]),
      colorRow('sleeve','lightG',[[0,1],[.5,.1],[1,1]]),
      colorRow('sleeve','darkB',[[0,.1],[.5,.92],[1,.1]])]},
    {op:'motion-clip',id:'flash',duration:.5,tracks:{},propertyTracks:[
      colorRow('badge','lightR',[[0,1],[.25,.32],[.5,1]]),
      colorRow('badge','darkG',[[0,.11],[.25,.98],[.5,.11]]),
      colorRow('sleeve','alpha',[[0,1],[.25,.36],[.5,1]])]},
    {op:'motion-layer',id:'dusk-in',clip:'dusk',loop:true,fadeIn:.5,fadeOut:.25,fadeCurve:'sine'},
    {op:'motion-layer',id:'reflection',clip:'flash',start:.125,end:2.625,rate:-2,offset:.5,loop:true,
      fadeIn:.125,fadeOut:.375,mode:'add',weight:.72}
  ]});
  return source;
}

export function slotTint(model){
  const at=propertySampler(model),slots=new Map(model.rig.slots.map(s=>[s.id,s.tint]));
  return (t,id)=>({...neutralTint,...slots.get(id),...at(t).tints?.[id]});
}
