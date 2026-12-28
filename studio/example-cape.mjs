import {scout} from './example-scout.mjs';
import {documentSession} from './model.mjs';

const bone=(id,target,channel,keys)=>({kind:'bone',id,target,channel,keys});

// Reuse the action puppet. Its art hangs to the left of the local bone origins.
export function cape(){
  const m=scout(),{rig,animation}=m;
  m.title='披风试验 · 起跑、急停、风场与复位';
  m.view=[-65,-4,500,300];rig.outfitStack=['crimson'];
  const cloth=['cloth1','cloth2','cloth3'];
  const rules=cloth.map((id,i)=>({
    id:'drag-'+id,type:'physics',bone:id,space:'bone',tip:[-rig.bones.find(b=>b.id===id).length,0],
    initial:'cycle',frequency:3.9-i*.55,damping:.63,inertia:.8,limit:12,resetDistance:64,mass:1,
    gravity:270,wind:-160,angleMix:.68,scaleXMix:.09,scaleYMix:.05,shearMix:.08
  }));
  rig.bones.push({id:'ground',x:147,y:253,angle:0,length:1});
  rig.skins.push({id:'groundShade',target:'shadow',weights:{ground:1}});
  rig.constraints=[...rules,{id:'shadowX',type:'copy',from:'hip',bone:'ground',channels:['x']}];
  rig.outfits[0].constraints=rules.map(r=>r.id);
  const walk=(keys,settled=0)=>[...keys.slice(0,-1),...keys.map(([t,v,curve])=>[.8+t,v,curve]),
    [1.75,settled,'smooth'],[9.8,settled,'smooth'],[10,keys[0][1]]];
  const stance={rear:9,front:-7,arm:3};
  const rows=animation.propertyTracks.map(r=>({...r,keys:walk(r.keys,stance[r.target])}));
  const bob=rows.find(r=>r.id==='bounce');
  bob.keys=bob.keys.filter(k=>k[0]<=1.6);
  bob.keys.push([1.73,186,'smooth'],[2,182],[10,182]);
  animation.duration=10;
  animation.tracks.stride=walk(animation.tracks.stride);
  animation.propertyTracks=[...rows,
    bone('run','hip','x',[[0,95],[1.6,207],[1.67,210],[2,207],[8,207,'step'],[8.01,95],[10,95]]),
    bone('brake','torso','angle',[[0,0],[.25,7],[1.6,7],[1.75,14],[2.1,-4],[2.6,0],[10,0]]),
    ...rules.map(c=>({id:'gust-'+c.id,kind:'constraint',target:c.id,channel:'wind',
      keys:[[0,-160],[3,-160],[3.6,-1120],[4.25,-260],[4.9,-690],[6,-160],[10,-160]]})),
    ...rules.map((c,i)=>({id:'lift-'+c.id,kind:'constraint',target:c.id,channel:'forceY',
      keys:[[0,0],[3,0],[3.5+i*.08,-1800],[4.25,320],[4.8+i*.06,-1210],[6,0],[10,0]]})),
    ...rules.map(c=>({id:'jump-'+c.id,kind:'constraint',target:c.id,channel:'reset',keys:[[0,0,'step'],[8.01,1,'step'],[8.02,0,'step']]}))];
  animation.events=[{id:'stop',time:1.6,name:'stop'},{id:'wind',time:3,name:'gust'},{id:'reset',time:8.01,name:'reset'}];
  documentSession(m);return m;
}
