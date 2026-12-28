import {execFileSync} from 'node:child_process';
import {movieClock} from './export-media.mjs';
import {frameRate,sceneFormat,totalFrames} from './scene-model.mjs';

// Studio 可带全零 AAC。只取第一段脱离静音的 PCM，长片无需整轨留在内存。
function audible(file){
  const bytes=execFileSync('ffmpeg',['-nostdin','-v','error','-xerror','-i',file,'-map','0:a:0',
    '-af','aformat=sample_fmts=s16,silenceremove=start_periods=1:start_threshold=0:detection=peak',
    '-frames:a','1','-f','s16le','pipe:1']);
  return bytes.length>0;
}

function probe(file){
  const data=execFileSync('ffprobe',['-v','error','-show_entries',
    'format=format_name:stream=codec_type,codec_name,width,height,r_frame_rate,time_base,duration_ts:frame=media_type,pts',
    '-of','json',file],{maxBuffer:64*1024*1024});
  const {format,streams,frames}=JSON.parse(data);
  const videos=streams.filter(s=>s.codec_type==='video');
  if(!format.format_name.split(',').includes('mp4')||videos.length!==1||videos[0].codec_name!=='h264')
    throw Error('成片需要 MP4 和一条 H.264 视频轨');
  const hasTrack=streams.some(s=>s.codec_type==='audio');
  if(streams.some(s=>s.codec_type==='audio'&&s.codec_name!=='aac'))throw Error('MP4 音轨需要 AAC');
  const pts=frames.filter(f=>f.media_type==='video').map(f=>f.pts);
  return {stream:videos[0],audio:hasTrack&&audible(file),pts};
}

// 逐帧比对解码后的展示时间。带 B 帧的压缩包顺序不等于画面顺序。
export function filmClock(file,project,fps){
  const {stream,audio,pts}=probe(file);
  const {width,height,time_base,duration_ts,r_frame_rate}=stream;
  const [num,den]=time_base.split('/').map(Number);
  const tick=num/den;
  const byFrame=project.format===sceneFormat;
  const rate=frameRate(byFrame?project.fps:fps??r_frame_rate);
  const frames=byFrame&&totalFrames(project);
  const duration=byFrame?frames/rate:project.animation.duration;
  const count=byFrame?frames:movieClock(duration,{fps:rate}).count;
  if(byFrame&&(width!==project.width||height!==project.height))
    throw Error('分场尺寸与影片不符');
  if(pts.length!==count)throw Error('工程需要 '+count+' 帧，影片有 '+pts.length+' 帧');
  for(const [i,stamp] of pts.entries()){
    if(!Number.isSafeInteger(stamp)||Math.abs(stamp*tick-i/rate)>tick/2+1e-9)
      throw Error('成片 F'+i+' 时间戳与工程不符，应为 '+i/rate+' 秒');
  }
  // Studio MP4 以 48 kHz 定片尾，分场片可直接用视频轨的时基。
  const tolerance=Math.max(tick,1/48000)/2+1e-9;
  if(!Number.isSafeInteger(duration_ts)||Math.abs(duration_ts*tick-duration)>tolerance)
    throw Error('成片时长与工程不符，应为 '+duration+' 秒');
  return {width,height,rate,count,duration,audio,byFrame};
}

export function cueFrame({duration,rate,count},time){
  if(!Number.isFinite(time)||time<0||time>=duration)
    throw Error('书签或封面超出影片范围 '+time+' 秒');
  return Math.min(count-1,Math.round(time*rate));
}

export function filmPoster(file,frame){
  return execFileSync('ffmpeg',['-nostdin','-v','error','-xerror','-i',file,'-an','-frames:v','1',
    '-vf','select=eq(n\\,'+frame+'),scale=640:520:force_original_aspect_ratio=decrease:force_divisible_by=2',
    '-threads','1','-q:v','2','-c:v','mjpeg','-f','image2pipe','pipe:1']);
}