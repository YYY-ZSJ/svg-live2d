import {documentSession} from './model.mjs';
import {indexTree} from './document-read.mjs';
import {scout} from './example-scout.mjs';

const path=(d,fill,alpha=1)=>['path',{d,fill,opacity:String(alpha)}];
const tint=(target,channel,keys)=>({kind:'tint',id:target+'-'+channel,target,channel,keys});

function arc(id,i){
  const reach=338+Math.sin(Math.PI*i/5)*9,y=113-i*11,x=reach-25-i*6;
  return ['g',{id},
    path('M242 146Q'+(x-9)+' '+y+' '+(x-22)+' '+(y-11)+'Q'+reach+' '+(y+8)+' '+reach+' 146Z','white',.23),
    path('M267 147Q'+(reach-36)+' '+(y+26)+' '+x+' '+y+'Q'+(reach-2)+' '+(y+17)+' '+reach+' 146Z','white',.62),
    path('M'+x+' '+y+'Q'+reach+' '+(y+19)+' '+reach+' 146L'+(reach-5)+' 146Q'+(reach-6)+' '+(y+20)+' '+x+' '+y,'white'),
    path('M'+(x-27)+' '+(y-7)+'l12 3 5 7-13-4Z','white',.66)];
}

function loadout(){
  const m=scout(),svg=m.source.svg;
  m.title='金羽巡卫 · 换刃与刀光';
  const weapon=indexTree(svg).get('sword'),moon=structuredClone(weapon);
  moon[1].id='moon';
  const blade=moon.find(n=>n[1]?.d?.startsWith('M238 140'));
  blade[1].fill='#a8f4ff';
  moon.push(path('M236 146L274 142L313 146L274 150Z','#1c8ba5'),path('M240 144L272 146L240 148Z','#fff'));
  const frames=Array.from({length:6},(_,i)=>'arc'+(i+1));
  svg.splice(svg.indexOf(weapon),0,...frames.map(arc),moon);
  for(const target of [...frames,'moon'])m.rig.skins.push({id:target,target,weights:{arm:1}});
  m.rig.slots.push({id:'weapon',active:'gold',choices:{gold:'sword',ice:'moon'}},
    {id:'trail',active:frames[0],choices:Object.fromEntries(frames.map(id=>[id,id])),
      sequence:{frames,fps:12.5,mode:'pingpong'},tint:{lightR:.4,lightG:.93,lightB:1}},
    {id:'guard',active:'on',choices:{on:'helmet'}});
  m.rig.outfits.push({id:'frost',choices:{weapon:'ice'}});
  return m;
}

const lightTrail=()=>tint('trail','alpha',[[0,0],[.16,0],[.24,.5],[.32,1],[.42,.7],[.56,0]]);

export function armedScout(){
  const m=loadout();
  m.title='金羽巡卫 · 林间疾行';
  m.rig.slots.find(s=>s.id==='trail').tint.alpha=0;
  m.animation.clips.find(c=>c.id==='slash').propertyTracks.push(lightTrail());
  const hurt=m.animation.clips.find(c=>c.id==='hurt');
  delete hurt.materials;
  for(const [channel,rest,value] of [['darkR',0,.66],['lightG',1,.64],['lightB',1,.33]])
    hurt.propertyTracks.push(tint('guard',channel,[[0,rest],[.07,value],[.31,rest]]));
  documentSession(m);
  return m;
}

export function slash(){
  const m=loadout(),trail=lightTrail();
  trail.keys.push([.8,0]);
  m.animation.propertyTracks.push(trail,
    tint('guard','lightG',[[0,1],[.42,1],[.5,.48],[.68,1]]),
    tint('guard','lightB',[[0,1],[.42,1],[.5,.23],[.68,1]]),
    tint('guard','darkR',[[0,0],[.42,0],[.5,.17],[.68,0]]));
  documentSession(m).dispatch({op:'motion-layer',id:'swing',clip:'slash',loop:false});
  return m;
}
