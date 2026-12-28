import {indexTree} from './document-read.mjs';
import {documentSession} from './model.mjs';
import {strike} from './example-strike.mjs';

// One wrist control samples a shared muscle correction, a palm colour and a weapon slot.
export function grip({starter=false}={}){
  const m=strike(),{rig,source:{svg},animation}=m;
  m.title='金羽巡卫 · 蓄力换刃';
  const sword=indexTree(svg).get('sword'),moon=indexTree(svg).get('moon');
  const palm=['g',{id:'palm'},...sword.splice(-2)];
  moon.splice(-2);
  svg.push(palm,['path',{id:'spark',d:'M216 139L218 144L223 146L218 148L216 153L214 148L209 146L214 144Z',fill:'#fffde0'}]);
  rig.parameters.charge={min:0,max:1,default:0};
  rig.parameters.bias={min:-1,max:1,default:0};
  m.pose.charge=m.pose.bias=0;
  rig.bones.find(b=>b.id==='wrist').drivers={angle:[{parameter:'bias',gain:4}]};
  rig.bones.push({id:'power',parent:'wrist',x:0,y:0,angle:0,length:7,drivers:{
    scaleX:[{parameter:'charge',gain:.48}],scaleY:[{parameter:'charge',gain:.48}],angle:[{parameter:'charge',gain:45}]}});
  rig.skins.push({id:'hand',target:'palm',weights:{wrist:1}},{id:'spark',target:'spark',weights:{power:1}});
  const muscle=animation.propertyTracks.find(t=>t.id==='cuff');
  muscle.keys=[[0,muscle.keys[0][1],'smooth'],[1,muscle.keys[1][1]]];
  const power={id:'power-up',label:'手甲蓄力',duration:1,tracks:{charge:[[0,0,'linear'],[1,1]]},
    materials:[{id:'ember',target:'palm',keys:[{at:0},{at:1,multiply:[1,.62,.48],add:[.66,.22,.05]}]}],
    propertyTracks:[muscle,{kind:'slot',target:'weapon',id:'grip-blade',channel:'attachment',keys:[[0,'gold'],[.62,'ice']]}],
    events:[{id:'click',name:'click',time:.62}]};
  const angle=(target,keys)=>({kind:'bone',target,id:target,channel:'angle',keys});
  const move=(id,label,peak)=>({id,label,duration:1.6,tracks:{},propertyTracks:[
    angle('wrist',[[0,-24,'smooth'],[peak,28,'smooth'],[1.6,-24]]),
    angle('arm',[[0,-10,'smooth'],[peak,-30,'smooth'],[1.6,-10]])]});
  m.animation={duration:3.2,loop:true,tracks:{bias:[[0,0],[.8,1],[1.6,0],[2.4,-1],[3.2,0]]},
    propertyTracks:[angle('arm',[[0,-10]]),angle('wrist',[[0,-24,'smooth'],[.8,0,'smooth'],[1.6,28,'smooth'],[3.2,-24]])],
    clips:[power,move('draw','慢拔',1.2),move('lunge','直刺',.32)]};
  if(!starter)rig.sliders=[{id:'charge-up',clip:power.id,bone:'wrist',channel:'angle',range:[-24,28]}];
  documentSession(m);
  return m;
}
