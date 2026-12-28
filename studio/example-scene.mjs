import {newFilm,newShot,newActor,checkFilm,totalFrames} from './scene-model.mjs';
import {fox} from './example-fox.mjs';
import {landscape} from './scene-landscape.mjs';
import {runtimeModel} from './web-runtime.mjs';
import {stereoPcm,mixRate} from './export-wave.mjs';

const key=(t,x,y,scale,angle=0,opacity=1)=>[t,{x,y,scale,angle,opacity},'smooth'];
function sound(id,name,samples){
  return {id,name,mime:'audio/wav',data:Buffer.from(stereoPcm(samples)).toString('base64')};
}
function chime(){
  const samples=new Float32Array(mixRate*2);
  for(let i=0;i<mixRate;i++){
    const t=i/mixRate,phase=2*Math.PI*660*t;
    const wave=(Math.sin(phase)+.43*Math.sin(phase*1.5)+.25*Math.sin(phase*4.01))*Math.exp(-6*t)*Math.min(1,t*150);
    samples[i*2]=samples[i*2+1]=wave*.37;
  }
  return sound('bell','提示铃.wav',samples);
}

function bladeSound(impact){
  const samples=new Float32Array(mixRate*2);
  let seed=71,low=0,fast=0;
  for(let i=0;i<mixRate;i++){
    const t=i/mixRate-impact;
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const n=seed/2**31-1;
    low+=.04*(n-low);fast+=.26*(n-fast);
    const air=(fast-low)*.28*Math.exp(-160*(t+.055)**2);
    const phase=2*Math.PI*t;
    const ring=t<0?0:(Math.sin(997*phase)+.46*Math.sin(1743*phase)+.27*Math.sin(2794*phase))*
      Math.min(1,t*620)*.145*Math.exp(-6*t);
    const pan=Math.tanh(t*12)*.45;
    samples[i*2]=air*(1+pan)+ring;
    samples[i*2+1]=air*(1-pan)+ring;
  }
  return sound('blade','破风与剑鸣.wav',samples);
}
const ding=(start,pan,rate)=>({sound:'bell',start,end:start+20,offset:0,pan,rate,volume:.66,fadeIn:0,fadeOut:5,loop:false});

export function exampleScene(avatar,scout,{transitions=false}={}){
  const f=newFilm(avatar),first=f.shots[0],second=newShot(f,'林间会合',48),last=newShot(f,'巡卫亮剑',48);
  f.title='月下会合';f.models.push({id:'m2',model:runtimeModel(scout)});
  f.shots.push(second,last);f.groups.push({...landscape(),id:'valley'});
  for(const s of f.shots)s.background='valley';
  first.name='琥珀传信';first.camera.push(key(95,600,352,1.1));
  first.actors[0].keys=[key(0,578,415,1.86),key(49,585,406,1.86,-2),key(95,578,415,1.86)];

  const left=newActor(f,second,'m1');
  left.clip='listen';left.mirror=true;left.loop=false;
  left.keys=[key(0,310,525,1.18),key(47,308,531,1.18,2)];
  const runner=newActor(f,second,'m2');
  runner.mirror=true;runner.rate=1.12;
  runner.keys=[key(0,1378,455,1.16),key(39,969,421,1.69),key(47,949,432,1.69,-1)];
  second.camera=[key(0,695,349,1.1),key(47,640,352,1)];
  second.actors.push(left,runner);
  second.audio=[ding(5,.65,1.25),ding(25,.3,1.5)];
  const sword=newActor(f,last,'m2');
  sword.clip='slash';sword.mirror=true;sword.loop=false;sword.rate=.51;
  sword.keys=[key(0,929,417,1.8),key(17,893,411,1.88),key(47,898,417,1.84)];
  last.actors.push({...left,clip:'nod',keys:[key(0,308,531,1.18,2),key(47,288,529,1.2,-4)]},sword);
  last.camera=[key(0,640,353,1.03),key(15,642,378,1.125,-1.7),key(34,640,360,1.08),key(42,640,360,1.08),key(47,640,360,1.08,0,0)];
  last.audio=[ding(15,-.2,1)];
  if(transitions){
    second.transition={kind:'dissolve',frames:12};
    last.transition={kind:'wipe-right',frames:8};
    const intro=second.transition.frames;
    second.frames+=intro+last.transition.frames;
    second.camera.at(-1)[0]=second.frames-1;
    for(const a of second.actors)a.end=second.frames;
    for(const k of runner.keys)k[0]+=intro;
    for(const cue of second.audio){cue.start+=intro;cue.end+=intro;}
  }
  f.sounds.push(chime());f.music.push({...ding(0,-.3,.75),volume:.16,end:totalFrames(f)});
  return checkFilm(f);
}

// 「金羽，你听，林子里有动静。」Four seconds of speech and room for the listening pose.
export function forestScene(wav,scout){
  const cues=[
    [0,'sil'],[.245,'sil'],[.307,'CH'],[.362,'I'],[.433,'I'],[.49,'U'],[.625,'U'],[.692,'sil'],
    [1,'sil'],[1.08,'I'],[1.15,'I'],[1.22,'CH'],[1.29,'I'],[1.43,'I'],[1.51,'sil'],
    [1.83,'sil'],[1.908,'L'],[1.99,'I'],[2.075,'CH'],[2.144,'I'],[2.216,'L'],[2.28,'I'],
    [2.374,'I'],[2.49,'O'],[2.58,'U'],[2.636,'CH'],[2.69,'O'],[2.78,'U'],[2.829,'CH'],
    [2.9,'I'],[2.994,'I'],[3.08,'sil'],[4,'sil']
  ].map(([time,shape])=>({time,shape}));
  const avatar=fox(wav,{uri:'forest.wav',cues});
  avatar.title='琥珀 · 林间传信';
  Object.assign(avatar.animation.tracks,{
    gaze:[[0,0],[.19,.85],[.75,.63],[1.2,.8],[1.61,-.96],[2.27,-1],[2.69,-.3],[3.12,.68],[4,.8]],
    yaw:[[0,.05],[.37,.89],[.75,.6],[1.51,.73],[1.94,-.91],[2.56,-.78],[3.26,.55],[4,.71]],
    pitch:[[0,0],[.28,.4],[.62,-.48],[1,.18],[1.36,-.43],[1.9,.56],[2.55,.14],[3,-.3],[3.5,.21],[4,.16]],
    blink:[[0,0],[.67,0],[.75,1],[.84,0],[1.6,0],[1.69,1],[1.8,0],[3.11,0],[3.2,1],[3.31,0],[4,0]],
    joy:[[0,.18],[.44,.6],[.84,.22],[1.75,0],[3.4,.18],[4,.06]]
  });
  const film=exampleScene(avatar,scout,{transitions:true});
  const [first,second,last]=film.shots;
  first.actors[0].volume=2.15;
  const sword=last.actors[1],swing=scout.animation.clips.find(c=>c.id===sword.clip);
  const hit=swing.events.find(e=>e.name==='hit').time/sword.rate;
  const start=Math.max(0,Math.round((hit-.24)*film.fps));
  film.sounds.push(bladeSound(hit-start/film.fps));
  last.audio=[{...ding(start,-.2,1),sound:'blade',volume:.95,end:start+film.fps}];
  first.captions=[{start:5,end:41,text:'金羽，你听。'},{start:44,end:81,text:'林子里有动静。'}];
  second.captions=[{start:17,end:53,text:'（两声清脆的铃响）'}];
  last.captions=[{start:Math.round(hit*film.fps),end:41,text:'（剑鸣）'}];
  return checkFilm(film);
}
