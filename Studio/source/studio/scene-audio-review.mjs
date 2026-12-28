import {mixRate,pcmLevel,stereoPcm} from './export-wave.mjs';
import {sceneMix,sceneSample} from './scene-audio.mjs';
import {sceneTrack,cueFields,fieldsOnly,sceneIndex} from './scene-recipe.mjs';

// Use the same rounded sample boundaries as sceneMix, including fractional fps.
function frameAt(sample,fps){
  const frame=Math.floor(sample*fps/mixRate);
  return sceneSample(frame+1,fps)<=sample?frame+1:frame;
}

export function reviewSceneMix(film,focus,wave){
  fieldsOnly(focus,['shot','cue','mix']);
  const {shot,base,limit,list}=sceneTrack(film,focus.shot);
  const index=focus.cue===undefined?undefined:sceneIndex(list,focus.cue,'声音');
  const cue=index===undefined?null:list[index];
  const range=focus.mix===true||focus.mix===undefined?(cue?[cue.start,cue.end]:[0,limit]):focus.mix;
  if(!Array.isArray(range)||range.length!==2||!range.every(Number.isInteger)||
    range[0]<0||range[0]>=range[1]||range[1]>limit)throw Error('mix 需要有效区间 [入帧,出帧]，出帧不含在内');
  const [from,to]=range.map(frame=>frame+base),{fps}=film;
  const first=sceneSample(from,fps),count=sceneSample(to,fps)-first;
  if(!Number.isSafeInteger(count)||wave&&44+4*count>=2**32)throw Error('混音过长，请缩短 focus.mix 区间');
  const peak=[0,0];
  let clipped=0,firstClip=null,peakFrame=null,pcm;
  // Meter large ranges in blocks. The requested WAV uses the original PCM encoder once.
  const meterSamples=1024*1024; // 8 MiB of stereo float samples
  const block=wave?to-from:Math.floor(meterSamples*fps/mixRate);
  for(let start=from;start<to;start+=block){
    const data=sceneMix(film,start,Math.min(start+block,to)),offset=sceneSample(start,fps);
    for(let i=0;i<data.length;i++){
      const level=pcmLevel(data[i]),value=Math.abs(data[i]),channel=i%2;
      if(value>peak[0]&&value>peak[1])peakFrame=frameAt(offset+Math.floor(i/2),fps);
      if(value>peak[channel])peak[channel]=value;
      if(level>=32768||level< -32768){
        clipped++;
        firstClip??=frameAt(offset+Math.floor(i/2),fps);
      }
    }
    if(wave)pcm=stereoPcm(data);
  }
  const settings=cue&&Object.fromEntries(cueFields.map(k=>[k,cue[k]]));
  return {pcm,focus:{shot,cue:index,...settings,range:[from,to],samples:count,
    peak:peak.map(v=>Number(v.toFixed(6))),peakFrame,clipped,firstClip}};
}
