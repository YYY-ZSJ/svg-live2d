// 25 帧。第 10–16 帧两幕交叠，13 号帧的左右边界落在不同的采样相位。
import {writeFileSync} from 'node:fs';
import {fox} from '../../example-fox.mjs';
import {mixRate,stereoPcm} from '../../export-wave.mjs';
import {checkFilm,newFilm,newShot,newActor,newSoundCue,totalFrames} from '../../scene-model.mjs';

const signal=new Float32Array(4*mixRate*2);
// 双声道校验信号。正反向、错一采样和静音的结果都不同。
for(let i=0;i<signal.length/2;i++){
  signal[i*2]=((i%271)/271-.5)*.28;
  signal[i*2+1]=((i%487)/487-.5)*.18;
}
const film=newFilm(fox(Buffer.from(stereoPcm(signal))),{width:240,height:136,fps:'30000/1001'});
film.title='林间回声';
film.groups=[{id:'sky',color:'#29476f',layers:[]}];
const a=newShot(film,'传声',17),b=newShot(film,'回声',15);
film.shots=[a,b];
b.transition={kind:'dissolve',frames:7};
for(const shot of film.shots){
  shot.background='sky';
  const actor=newActor(film,shot,'m1');
  actor.clip='speech';
  actor.offset=shot===a ? .1375 : .0167;
  actor.rate=shot===a?1.135:1.23;
  actor.mirror=shot===b;
  actor.overlay={start:.02,end:.681,offset:3.871,rate:shot===a?-1.35:-.87,weight:.86,
    loop:true,fadeIn:.071,fadeOut:.119};
  actor.keys[0][1].x=shot===a?81:159;
  actor.keys.push([shot.frames-1,{...actor.keys[0][1],x:120,angle:5},'smooth']);
  shot.actors.push(actor);
}
a.captions=[{start:8,end:16,text:'喂？'}];
b.captions=[{start:1,end:9,text:'听到了。'}];
film.captions=[{start:7,end:20,text:'林间 <回声> & 风'}];
const tap={id:'tap',mime:'audio/wav',data:Buffer.from(stereoPcm(signal.slice(0,2400))).toString('base64')};
film.sounds=[tap];
b.audio=[{...newSoundCue(tap,1,b.frames,film.fps),end:9,loop:true,pan:.6,fadeIn:1,fadeOut:2}];
film.music=[{...newSoundCue(tap,9,totalFrames(film),film.fps),end:22,offset:.0039,
  rate:.83,loop:true,volume:.3,fadeIn:3,fadeOut:4}];
writeFileSync(process.argv[2],JSON.stringify(checkFilm(film)),{flag:'wx'});
