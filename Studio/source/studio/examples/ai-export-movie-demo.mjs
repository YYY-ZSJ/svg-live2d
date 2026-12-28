import {writeFileSync} from 'node:fs';
import {turn} from '../example-turn.mjs';
import {mixRate,stereoPcm} from '../export-wave.mjs';
import {soundCommand} from '../performance-clips.mjs';
import {documentSession} from '../model.mjs';

// Two short, separated channel probes make a swapped or missing channel audible.
function probe(){
  const signal=new Float32Array(mixRate); // Half a second of stereo PCM.
  for(let i=80;i<8200;i++)signal[2*i]=.36*Math.sin(i*.083)*Math.exp(-i/2300);
  for(let i=10000;i<12400;i++)signal[2*i+1]=.18*Math.sin(i*.057);
  return Buffer.from(stereoPcm(signal)).toString('base64');
}

export function writeMovieDemo(path){
  const m=turn(),duration=65;
  const clip={id:'glance',duration:m.animation.duration,tracks:m.animation.tracks};
  m.animation={duration,loop:false,tracks:{},clips:[clip]};
  const session=documentSession(m);
  session.dispatch({op:'motion-layer',id:'actor',clip:clip.id,start:0,end:duration,loop:true});
  session.dispatch(soundCommand(m,{id:'pulse',uri:'pulse.wav',data:probe(),start:.05,volume:.8,pan:.45}));
  session.dispatch({op:'motion-layer',id:'pulse-sound',loop:true,end:duration});
  session.dispatch({op:'motion-layer',id:'reverse',clip:'pulse',rate:-1,offset:.5,start:.2,end:duration-.5,
    loop:true,weight:.65,pan:-.3});
  writeFileSync(path,JSON.stringify(m),{flag:'wx'});
}
