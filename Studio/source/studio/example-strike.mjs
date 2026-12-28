import {documentSession} from './model.mjs';
import {indexTree,svgXml} from './document-read.mjs';
import {regularCage} from './keyforms.mjs';
import {topologyId} from './deform-track.mjs';
import {armedScout} from './example-slash.mjs';

function sleeveRig(m){
  const {rig,source:{svg}}=m,index=indexTree(svg),sword=index.get('sword');
  const sleeve=['g',{id:'sleeve'},...sword.splice(2,2),
    ['path',{id:'trim',d:'M181 136L190 140L185 166L175 168Z',fill:'#dc583e'}],
    ['path',{d:'M185 137L189 139L184 167L180 168Z',fill:'#ffcf70'}]];
  index.get('moon').splice(2,2);
  svg.splice(svg.indexOf(index.get('arc1')),0,sleeve);
  rig.bones.find(b=>b.id==='arm').length=46;
  rig.bones.push({id:'wrist',parent:'arm',length:130,x:46,y:-2,angle:0});
  rig.attachments[0]={id:'blade',kind:'point',bone:'wrist',point:[130,0]};
  for(const s of rig.skins)if(s.weights.arm)s.weights={wrist:1};
  const mesh=regularCage(149,128,81,46,5,3);
  const skin={id:'sleeve',target:'sleeve',mesh,vertexWeights:mesh.vertices.map(([x])=>{
    const w=Math.max(0,Math.min(1,(x-187)/26));return {arm:1-w,wrist:w};
  })};
  rig.skins.push(skin);
  rig.constraints=[{id:'grip',type:'limit',bone:'wrist',min:-35,max:32}];
  rig.orders=[{id:'depth',parent:svg[1].id,targets:['helmet','sleeve']}];
  return skin;
}

export function strike(){
  const m=armedScout(),skin=sleeveRig(m);
  m.title='金羽巡卫 · 回锋练习';
  m.view=[-12,-24,388,320];
  m.source.svg[1].viewBox=m.view.join(' ');
  const clock=m.animation,points=skin.mesh.vertices;
  const row=(kind,id,target,channel,keys)=>({id,kind,target,channel,keys});
  const arm=row('bone','arm','arm','angle',[[0,-12,'smooth'],[.25,-39,[.32,.04,.7,1.23]],[.625,14,'smooth'],[1,-12]]);
  const angles=row('bone','wrist','wrist','angle',[[0,-8,'smooth'],[.25,-19,[.4,.02,.6,1.27]],[.5,27,'smooth'],[.75,6],[1,-8]]);
  const glow=row('tint','glow','trail','alpha',[[0,0],[.25,0],[.5,1],[.75,0],[1,0]]);
  const zero=points.map(()=>[0,0]),billow=points.map(([x,y])=>{
    const scale=Math.max(0,1-Math.abs(x-181)/30);return [-3*scale,(y-148)*.26*scale];
  });
  const cuff={...row('deform','cuff','sleeve','offsets',[[.25,zero,'smooth'],[.5,billow,'smooth'],[.75,zero]]),topology:topologyId(skin)};
  const grip=row('constraint','grip','grip','mix',[[0,1],[.5,.85],[1,1]]);
  const order=row('order','depth','depth','sequence',[[0,null],[.25,['sleeve','helmet']],[.5,null]]);
  const legs=clock.propertyTracks.filter(r=>r.target!=='arm');
  const stride=clock.tracks.stride;
  for(const track of [stride,...legs.map(r=>r.keys)])track.forEach((k,i)=>k[0]=i/4);
  m.animation={duration:1,loop:true,tracks:{stride},propertyTracks:[angles,glow,cuff,arm,grip,order,...legs],
    materials:[{id:'flash',target:'sword',keys:[{at:0},{at:.375,alpha:.88},{at:.5,add:[.34,.54,.48]},{at:.625},{at:1}]}],
    events:[{id:'hit',time:.5,name:'命中',payload:{point:'blade'}},{id:'ring',time:.5,name:'金属声'}],
    clips:[{id:'draft',label:'回锋副本',duration:1,tracks:{}},...clock.clips]};
  documentSession(m);
  return m;
}

export function revisedSleeve(model){
  const svg=structuredClone(model.source.svg),index=indexTree(svg),sleeve=index.get('sleeve');
  index.get('trim')[1].fill='#176787';
  sleeve[1].id='sleeve-v2';
  sleeve.push(['path',{id:'pin',d:'M181 142L190 151L181 161L172 151Z',fill:'#c73649'}],
    ['path',{id:'pin-shine',d:'M181 143L184 149L189 151L183 153L181 159L179 153L173 151L179 149Z',fill:'#fff9ab'}]);
  return svgXml(svg);
}
