import {mixRate} from './export-wave.mjs';
import {sceneSample} from './scene-audio.mjs';
import {subtitleFiles} from './scene-captions.mjs';
import {totalFrames} from './scene-sequence.mjs';

const zipEntries=0xffff;

export function sceneAudioRange(film,start,end){
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>=end||end>totalFrames(film))
    throw Error('请使用影片内的半开帧区间');
  const {fps}=film;
  const audio={rate:mixRate,start:sceneSample(start,fps),end:sceneSample(end,fps)};
  if(!Number.isSafeInteger(audio.end)||audio.end<=audio.start)throw Error('混音区间超出采样精度');
  // Stereo signed 16-bit PCM, including its 44-byte RIFF header.
  if(44+4*(audio.end-audio.start)>=2**32)throw Error('音轨超过 WAV 容量，请分段输出');
  return audio;
}

// Package times remain absolute. Only numbered filenames and subtitle timestamps are local.
export function scenePackage(film,start,end,transparent,samples=1){
  const {width,height,fps}=film,audio=sceneAudioRange(film,start,end);
  const manifest={fps,width,height,transparent,start,end,audio};
  if(samples>1)manifest.supersample=samples;
  const subtitles=subtitleFiles(film,start,end);
  if(Object.keys(subtitles).length)manifest.captionFiles=Object.keys(subtitles);
  return {manifest,subtitles};
}

export function frameRows(film,start,first,end){
  if(![start,first,end].every(Number.isSafeInteger)||start<0||first<start||first>=end||
    end>totalFrames(film)||end-first>zipEntries)throw Error('帧索引区间无效或过长，请分页读取');
  return Array.from({length:end-first},(_,i)=>{
    const frame=i+first,name='frame-'+String(frame-start+1).padStart(6,'0')+'.png';
    return {name,frame,time:frame/film.fps};
  });
}

export function checkBrowserZip({start,end,captionFiles=[]}){
  const maxFrames=zipEntries-2-captionFiles.length; // frames.json, mix.wav and optional captions
  if(end-start>maxFrames)throw Error('浏览器 ZIP 最多 '+maxFrames+' 帧，请缩短选区或用命令行 ZIP');
  return maxFrames;
}
