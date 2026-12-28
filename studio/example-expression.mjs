import {veil} from './example-veil.mjs';
import {documentSession} from './model.mjs';
import {indexTree} from './document-read.mjs';

export function expressionLesson(wav,{starter=false,gold=false}={}){
  const m=veil(wav),s=documentSession(m);
  m.title='琥珀 · 换瞳与抬眉';
  const axes=['yaw','pitch'].map(parameter=>({parameter,keys:[-1,0,1]}));
  const keys=axes[0].keys.flatMap(x=>axes[1].keys.map(y=>({at:[x,y],value:{
    offsets:Array.from({length:15},(_,i)=>[x*(i%5-2)*.45,y*(i%5-2)**2*.35])}})));
  const value={id:'forehead',kind:'warp',targets:[],grid:{bounds:[118,142,164,18],cols:4,rows:2},axes,keys};
  s.dispatch({op:'batch',commands:[{op:'deformer.set',value},
    ...[139,261].map((x,i)=>({op:'deformer.bind',id:value.id,target:'brow'+i,bounds:[x-19,142,40,16],cols:4,rows:2}))]});
  m.animation.tracks.blink.splice(1,3,[.14,0],[.25,1],[.39,0]);
  m.animation.tracks.gaze=[[0,0],[.2,1],[.95,.7],[2,-1],[3,-.8],[4,0]];
  if(gold)s.dispatch({op:'source.reimport',svg:revisedEyes(m),name:'eyes-v2.svg'});
  if(starter)for(const f of m.rig.forms)f.keys=f.keys.filter(k=>!k.generated);
  m.history={cursor:0,entries:[]};m.revision=0;
  return m;
}

export function revisedEyes(m){
  const svg=structuredClone(m.source.svg),index=indexTree(svg);
  for(const [i,x] of [139,261].entries()){
    const iris=index.get('iris'+i);
    iris[2][1].fill='#543256';iris[3][1].fill='#e98a37';
    iris[4][1].fill='#372645';
    iris.splice(5,1,['path',{id:'spark'+i,fill:'#fff9b8',d:'M'+(x-6)+' 173l2 7 6 2-6 2-2 7-2-7-6-2 6-2Z'}]);
  }
  index.get('head').push(['g',{id:'plum-pin',transform:'translate(290 111) rotate(25)'},
    ...Array.from({length:5},(_,i)=>['ellipse',{cx:'0',cy:'-10',rx:'7',ry:'10',transform:'rotate('+72*i+')',
      fill:'#c73c69',stroke:'#792947','stroke-width':'1.6'}]),
    ['circle',{r:'6',fill:'#ffdb7e',stroke:'#8f4148','stroke-width':'2'}]]);
  return svg;
}
