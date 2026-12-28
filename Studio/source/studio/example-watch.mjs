import {documentSession} from './model.mjs';
import {indexTree} from './document-read.mjs';
import {armedScout} from './example-slash.mjs';

const driver=(parameter,gain)=>[{parameter,gain}];
const skin=(target,bone)=>({id:target,target,weights:{[bone]:1}});

function visor({source,rig,pose,animation}){
  const svg=source.svg,helmet=indexTree(svg).get('helmet');
  const glass=helmet.find(n=>n[1]?.['clip-path']==='url(#window)');
  const eyes=glass.splice(3);
  for(const eye of eyes)Object.assign(eye[1],{y:'101',height:'14'});
  const smile=x=>['path',{d:'M'+x+' 111q5 -13 11 0',fill:'none',stroke:'#ffe796','stroke-width':'4','stroke-linecap':'round'}];
  svg.splice(svg.indexOf(helmet)+1,0,
    ['g',{id:'alert'},...eyes],
    ['g',{id:'cheer'},smile(156),smile(184)],
    ['path',{id:'mouth',fill:'#ffbf77',d:'M170 118Q176 120 182 118Q176 124 170 118Z'}]);
  for(const id of ['yaw','gazeX','gazeY','blink','joy','open','breath']){
    rig.parameters[id]={min:['yaw','gazeX','gazeY'].includes(id)?-1:0,max:1,default:0};
    pose[id]=0;
  }
  rig.bones.find(b=>b.id==='torso').drivers={y:driver('breath',-3.2)};
  rig.bones.push({id:'head',parent:'torso',x:14,y:-10,length:28,angle:0,
      drivers:{angle:driver('yaw',10),x:driver('yaw',4),y:driver('joy',-3)}},
    {id:'eyes',parent:'head',x:22,y:-25,length:18,angle:0,
      drivers:{x:driver('gazeX',5),y:driver('gazeY',2.5),scaleY:driver('blink',-.93)}},
    {id:'voice',parent:'head',x:22,y:-14,length:8,angle:0,
      drivers:{scaleY:driver('open',1.8),scaleX:driver('joy',.3),x:driver('yaw',1.8)}});
  rig.skins.find(s=>s.target==='helmet').weights={head:1};
  rig.skins.push(skin('alert','eyes'),skin('cheer','eyes'),skin('mouth','voice'));
  rig.slots.push({id:'mood',choices:{watch:'alert',laugh:'cheer'},active:'watch',parameter:'joy',stops:[{at:.5,choice:'laugh'}]});
  Object.assign(rig.attachments.find(a=>a.id==='helmet'),{bone:'head',points:[[-54,-53],[-26,-85],[21,-88],[54,-56],[48,-14],[5,2],[-49,-12]]});
  animation.clips.push({id:'smile',label:'展颜',duration:1.25,tracks:{
    joy:[[0,0,'smooth'],[.14,1],[.89,1,'smooth'],[1.25,0]],
    blink:[[0,0],[.09,1],[.21,0],[1,0],[1.09,1],[1.21,0]]}});
}

function weapons({source,rig}){
  const svg=source.svg,sword=indexTree(svg).get('sword');
  // Keep the arm and glove visible after the sword has been unequipped.
  const glove=structuredClone([...sword.slice(2,4),...sword.slice(-2)]);
  svg.splice(svg.indexOf(sword),0,['g',{id:'gauntlet'},...glove]);
  rig.skins.push(skin('gauntlet','arm'));
  const weapon=rig.slots.find(s=>s.id==='weapon');
  weapon.active='empty';weapon.choices.empty='gauntlet';
  rig.bones.push({id:'bladeTip',x:171,y:-2,parent:'arm',angle:0,length:5});
  Object.assign(rig.attachments.find(a=>a.id==='blade'),{bone:'bladeTip',point:[0,0]});
  const swordRule={exclusive:'sword',bones:['bladeTip']};
  Object.assign(rig.outfits.find(o=>o.id==='frost'),swordRule);
  rig.outfits.push({id:'steel',...swordRule,choices:{weapon:'gold'}});
  const labels={crimson:'赤焰披风',frost:'冰刃',steel:'金刃'};
  for(const outfit of rig.outfits)outfit.label=labels[outfit.id];
  rig.outfitStack=['steel'];
}

function runAndBreathe(animation){
  const stride=animation.duration,steps=4;
  function repeat(keys){
    const cycle=keys.slice(0,-1);
    const repeated=Array.from({length:steps},(_,i)=>cycle.map(([t,...value])=>[Number((t+stride*i).toFixed(6)),...value]));
    return [...repeated.flat(),[stride*steps,...keys.at(-1).slice(1)]];
  }
  animation.duration=steps*stride;
  animation.tracks.stride=repeat(animation.tracks.stride);
  for(const row of animation.propertyTracks)row.keys=repeat(row.keys);
  animation.tracks.breath=[[0,0,'smooth'],[1.3,1,'smooth'],[2.87,0],[3.2,0]];
  animation.tracks.blink=[[0,0],[.74,0],[.82,1],[.95,0],[2.59,0],[2.67,1],[2.79,0]];
}

export function watchScout(){
  const model=armedScout();
  model.title='金羽巡卫 · 守望';
  visor(model);weapons(model);runAndBreathe(model.animation);
  documentSession(model);
  return model;
}
