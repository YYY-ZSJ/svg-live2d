import {documentSession} from './model.mjs';
import {indexTree} from './document-read.mjs';
import {mixRate,stereoPcm} from './export-wave.mjs';
import {soundCommand} from './performance-clips.mjs';
import {pinInterval,traceContact} from './contact-trace.mjs';
import {grip} from './example-grip.mjs';

export const heel={bone:'front',move:'hip',point:[0,64],from:.375,to:.875,fps:24,fadeFrames:3};
const arc=[.22,.72,.46,1.66];
const track=(target,channel,keys)=>({kind:'bone',target,id:target+'-'+channel,channel,keys});
const smooth=rows=>rows.map(pair=>[...pair,'smooth']);

// A short plank impact and a softer brass after-ring, each with a known sample peak.
export function footSound(ring=false){
  const samples=new Float32Array(mixRate),decay=ring?15:31;
  const frequency=ring?742:109;
  for(let i=0;i<samples.length/2;i++){
    const t=i/mixRate,phase=2*Math.PI*frequency*t;
    const tone=.61*Math.cos(phase)+.24*Math.cos(phase*1.47)+.15*Math.cos(phase*4.19);
    const a=tone*Math.exp(-t*decay)*(ring?.18:.76);
    samples[2*i]=a;samples[2*i+1]=a*(ring?1:.83);
  }
  return Buffer.from(stereoPcm(samples));
}

function landingBoard(svg){
  const plank=['g',{id:'plank'},
    ['path',{d:'M50 251H287L319 273L304 283H29L18 273Z',fill:'#3c3040'}],
    ['path',{d:'M49 249H288L318 270H19Z',fill:'#ba6538'}],
    ['path',{d:'M49 249H288L302 258H35Z',fill:'#e99751'}],
    ['path',{d:'M78 249H84L64 270H57ZM248 249H253L274 270H267Z',fill:'#88412a'}],
    ['path',{d:'M19 270H318L306 275H25Z',fill:'#ffbf65'}],
    ['path',{d:'M162 252L170 261L162 269L154 261Z',fill:'#fff6ba'}],
    ['path',{d:'M162 256L166 261L162 265L158 261Z',fill:'#c15438'}]];
  svg.splice(svg.indexOf(indexTree(svg).get('shadow')),0,plank);
}

function animateStep(m){
  const {rig,animation:a}=m;
  landingBoard(m.source.svg);
  const eyes=indexTree(m.source.svg).get('helmet').find(n=>n[1]?.['clip-path']);
  eyes[1].id='lids';
  rig.parameters.blink={min:0,max:1,default:0};m.pose.blink=0;
  rig.forms=[...rig.forms??[],{id:'blink',target:'lids',pivot:[172,111],
    axes:[{parameter:'blink',keys:[0,1]}],keys:[{at:[1],value:{scale:[1,.09]}}]}];
  const foot={id:'step',time:.6,name:'踏板',payload:{side:'front'}};
  m.animation={duration:2,loop:false,tracks:{blink:[[.5,0,arc],[1,1,'smooth'],[1.18,0]],stride:[[0,0],[.4,7],[.9,-5],[2,0]]},
    clips:a.clips,events:[foot],propertyTracks:[
      track('hip','x',smooth([[0,131],[.375,147],[.625,163],[.875,147],[1.33,163],[2,166]])),
      track('hip','y',smooth([[0,174],[.375,182],[.625,176],[.875,182],[1.2,177],[2,182]])),
      track('front','angle',smooth([[0,-23],[.375,0],[.875,0],[1.25,25],[1.62,-12],[2,0]])),
      track('rear','angle',smooth([[0,10],[.375,18],[.625,-16],[1,-25],[1.4,0],[2,8]])),
      track('arm','angle',smooth([[0,-28],[.5,-25],[.9,-12],[1.5,-20],[2,-14]])),
      track('wrist','angle',[[.5,-18,arc],[1,16]])]};
}

export function step({fixed=false,audio=true}={}){
  const m=grip();m.title='金羽巡卫 · 踏板与回弹';animateStep(m);
  const s=documentSession(m);
  if(audio){
    for(const [id,start,pan] of [['heel',.5,-.16],['bell',.56,.68]]){
      const data=footSound(id==='bell').toString('base64');
      s.dispatch(soundCommand(m,{id,uri:id+'.wav',data,start,pan}));
    }
  }
  if(fixed){
    s.dispatch(pinInterval(m,heel,traceContact(m,heel).target));
    s.dispatch({op:'motion-event',id:'step',time:.5});
  }
  return m;
}

export const fixedStep=()=>step({fixed:true});
