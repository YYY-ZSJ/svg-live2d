import {fox} from './example-fox.mjs';
import {indexTree} from './document-read.mjs';
import {documentSession} from './model.mjs';
import {pendulumCommand,pendulumPreset} from './pendulum-presets.mjs';

export function hairTest({planar=true,wav}={}){
  const m=fox(wav);
  m.title='琥珀 · 发梢和星坠';
  indexTree(m.source.svg).get('head').push(['g',{id:'charm'},
    ['path',{d:'M74 170v39',stroke:'#653446','stroke-width':'3'}],
    ['path',{d:'M74 196l5 11 10 3-10 5-5 12-5-12-11-5 11-3Z',fill:'#ffda68',stroke:'#8a4740','stroke-width':'2'}],
    ['circle',{cx:'74',cy:'170',r:'6',fill:'#ffda68',stroke:'#8a4740','stroke-width':'2'}]]);
  const tip=m.rig.forms.find(f=>f.id==='lock3');
  m.rig.forms.push({...structuredClone(tip),id:'star',target:'charm',pivot:[74,170]});
  m.animation.tracks.yaw=[[0,0,'linear'],[.2,1],[.8,1,'linear'],[1,0],[1.65,0,'linear'],[1.95,-1],[2.3,-1,'linear'],[2.75,0],[4,0]];
  const s=documentSession(m);
  if(planar)s.dispatch(pendulumCommand(m,pendulumPreset(m,{parameter:'yaw',outputs:['hair1','hair2','hair3']})));
  return m;
}
