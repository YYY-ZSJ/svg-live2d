import fs from 'node:fs';
import {documentSession} from '../../model.mjs';
import {editFile} from '../../ai-output.mjs';
import {readSource} from '../../face-plan.mjs';
import {contours} from './contours.mjs';

const ops=[{op:'project.set',title:'纸蝶'}];
const param=(id,label,min=0)=>ops.push({op:'param.set',id,value:{min,max:1,default:0,label}});
for(const [id,label] of Object.entries({yaw:'转头',pitch:'俯仰',lean:'倾斜',sway:'发帘与长发',earL:'左侧耳饰',earR:'右侧耳饰',breathing:'呼吸',brow:'扬眉',ask:'疑惑'}))param(id,label,-1);
for(const [id,label] of Object.entries({smile:'笑意',open:'唇开合',round:'圆唇',fold:'纸翼收拢',glow:'金光'}))param(id,label);
const model=readSource('dusk.svg');
ops.push(...contours(model));

function form(target,axis,pivot,map){
  const keys=Object.entries(map).map(([n,value])=>({at:[+n],value})).sort((a,b)=>a.at[0]-b.at[0]);
  ops.push({op:'form.set',value:{id:axis+'-'+target,target,pivot,
    axes:[{parameter:axis,keys:[...new Set([0,...keys.map(x=>x.at[0])])].sort((a,b)=>a-b)}],keys}});
}
const change=(dx,dy,sx=1,sy=1,angle=0)=>({move:[dx,dy],scale:[sx,sy],angle});
const pair=(target,axis,pivot,a,b)=>form(target,axis,pivot,{'-1':a,1:b});
const fade=(target,axis,weights)=>form(target,axis,[0,0],Object.fromEntries(weights.map(([k,opacity])=>[k,{opacity}])));

pair('breath','breathing',[254,468],change(-1,1,1,.988),change(1,0,1,1.012));
pair('portrait','lean',[254,306],change(-3,2,1,1,-9),change(3,2,1,1,9));
pair('backHair','lean',[254,240],change(-6,0,1.015,1,-3),change(6,0,1.015,1,3));
for(const side of ['L','R']){
  const left=side==='L',s=left?-1:1;
  const center=[254+s*37,225],brow=[254+s*41,200];
  const look=(target,pivot,near,far)=>pair(target,'yaw',pivot,
    change(-(left?far[0]:near[0]),...(left?far.slice(1):near.slice(1))),
    change(left?near[0]:far[0],...(left?near.slice(1):far.slice(1))));
  look('eye'+side,center,[32,1,1.025,1],[18,-1,.71,.94]);
  look('orb'+side,center,[0,0,.99,1],[1,0,1.17,.98]);
  look('brow'+side,brow,[33,-1,1.03,1],[17,-2,.67,.94]);
  look('cheek'+side,[254+s*37,262],[29,1,1.02,1],[17,-1,.6,.91]);
  look('ear'+side,[254+s*75,237],[15,-1,1.19,1],[-12,1,.68,.94]);
  look('tuft'+side,[254+s*57,88],[11,0,1.07,1],[1,2,.82,.98]);
  pair('eye'+side,'pitch',center,change(-s*2,-12,1,.95),change(-s,14,.995,.94));
  pair('cheek'+side,'pitch',[254+s*37,262],change(0,-13),change(0,11,.95,.96));
  pair('brow'+side,'pitch',brow,change(-s,-11),change(-s,15));
  pair('ear'+side,'pitch',[254+s*75,237],change(0,6),change(0,-7));
  pair('tuft'+side,'pitch',[254+s*57,88],change(0,-5,1,.91),change(0,7,1,1.05));
  pair('tuft'+side,'ear'+side,[254+s*54,106],{angle:-11},{angle:11});
  pair('brow'+side,'brow',brow,change(0,3,1,.94,-s*10),change(0,-7,1,1.02,s*6));
  pair('brow'+side,'ask',brow,change(0,s*4,1,1,7),change(0,-s*4,1,1,-7));
  form('cheek'+side,'smile',[254+s*37,262],{1:change(0,-3,1.11,1.12)});
  form('eye'+side,'smile',center,{1:change(0,1,1.014,.89)});
  form('fold'+side,'blink',center,{1:{move:[0,6],opacity:.36}});
  fade('under'+side,'blink',[[0,1],[1,.23]]);
  fade('corner'+side,'blink',[[0,1],[.6,.7],[1,0]]);
  fade('shut'+side,'blink',[[0,0],[.66,0],[.91,.91],[1,1]]);
}
for(const [target,pivot,dx,dy,sx,up,down] of [
  ['chin',[254,305],22,0,.8,-12,-5],['forehead',[254,168],26,0,.9,-11,10],
  ['nose',[254,262],39,0,.84,-16,13],['lips',[254,283],29,0,.88,-13,7]]){
  pair(target,'yaw',pivot,change(-dx,dy,sx),change(dx,dy,sx));
  pair(target,'pitch',pivot,change(0,up),change(0,down));
}
fade('bridgeR','yaw',[[0,0],[1,.78]]);
fade('bridgeL','yaw',[[-1,.78],[0,0]]);
fade('restLips','smile',[[0,0],[1,1]]);
fade('smallLips','smile',[[0,1],[1,0]]);
fade('sealed','open',[[0,1],[.17,0],[1,0]]);
form('whisper','open',[254,282],{0:{opacity:0,scale:[.84,.055]},.16:{opacity:1,scale:[.89,.25]},1:{opacity:1,scale:[1,1.32]}});
form('whisper','round',[254,283],{1:change(0,0,.37,1.06)});
fade('tooth','round',[[0,1],[.45,0],[1,0]]);
fade('tongue','round',[[0,1],[.8,.2],[1,.05]]);
for(const s of ['L','R'])form('wing'+s,'fold',[74,364],{1:change(0,-2,.105,1.24,s==='L'?6:-6)});
fade('shine','glow',[[0,.25],[1,1]]);
for(const side of ['L','R'])fade('gleam'+side,'glow',[[0,0],[1,.64]]);
for(let i=0;i<3;i++)fade('dust'+i,'glow',[[0,0],[1,.82-i*.13]]);
for(const i of [0,5,7,15,19])fade('star'+i,'glow',[[0,.46+.08*(i%3)],[1,1]]);

const eyes={L:{white:['path715','path717'],iris:'irisL',upper:'upperL'},R:{white:['path675','path677'],iris:'irisR',upper:'upperR'}};
const rig=[{id:'paper',root:[74,376],targets:['paper']},...[[56,376],[42,385],[39,362]].map((root,i)=>({id:'dust'+i,root,targets:['dust'+i]}))];
const request={revision:0,head:{eyes,gaze:[7,4.6]},rig,ops};
if(process.argv.length===2)fs.writeFileSync('actor.json',JSON.stringify(request),{flag:'wx'});
else{
  const mode=process.argv[2];
  if(process.argv.length!==3||!['--preview','--direct'].includes(mode))throw Error('请选择 --preview 或 --direct');
  const args=mode==='--direct'?['--out','actor.svgrig.json','--brief']:['--brief'];
  console.log(JSON.stringify(editFile('dusk.svg',documentSession(model),request,args)));
}
