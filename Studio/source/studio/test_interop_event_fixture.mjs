import {pulseScene} from './test_interop_slot_fixture.mjs';
import {motionEventsBetween} from './motion-events.mjs';

export function cueScene(){
  const source=pulseScene(),{session}=source;
  const key=(id,time,int,name='hit',extra={})=>({id,time,name,payload:{int,float:int/8,string:'cue-'+int,...extra}});
  const events=[key('up',0,1,'enter'),key('first',.375,7),key('second',.375,8),
    key('latch',.5625,9,'fx/latch',{audio:'fx/latch.wav',volume:.75,balance:-.25}),key('down',1,2,'leave')];
  session.dispatch({op:'batch',commands:[
    {op:'motion-settings',loop:true},
    {op:'motion-event',...key('hit',.375,3)},
    {op:'motion-clip',id:'beat',duration:1,tracks:{},events},
    {op:'motion-layer',id:'lead',clip:'beat',loop:true},
    {op:'motion-layer',id:'echo',clip:'beat',start:.125,end:1.625,rate:-2,offset:.875,loop:true},
    {op:'motion-layer',id:'gate',clip:'beat',end:1,fadeIn:.5,fadeOut:.5,eventMinWeight:.5},
    {op:'motion-layer',id:'quiet',clip:'beat',end:1,weight:.25,eventMinWeight:.75}
  ]});
  return source;
}

export function fired(model){
  const a=model.animation;
  return motionEventsBetween({animation:{...a,loop:false}},0,a.duration,{includeStart:true});
}

// Imported SpineClip.loop owns a linked, deformable sleeve. A later native
// clip can legitimately have the ID "loop" and animate a different property.
export function ensembleScene(){
  const source=cueScene(),{session}=source;
  session.dispatch({op:'batch',commands:[
    {op:'motion-clip',id:'loop',duration:2,tracks:{},propertyTracks:[{
      id:'swing',target:'base',kind:'bone',channel:'angle',keys:[[0,0],[.5,36],[1,-16],[2,0]]
    }]},
    {op:'motion-layer',id:'head',clip:'loop',loop:true,weight:.75,fadeIn:.25,fadeOut:.25}
  ]});
  return source;
}

export const ensemblePlan={animation:'take',bake:{
  bones:true,deforms:true,orders:true,slots:true,events:true,tolerance:.0002,snapSteps:true
}};
