import {shotRanges,totalFrames} from './scene-sequence.mjs';

export const captionDefaults={visible:true,position:'bottom',size:5,color:'#ffffff',box:true};

export function checkCaptionTrack(rows,limit,label){
  if(rows===undefined)return;
  if(!Array.isArray(rows))throw Error(label+' 需要字幕列表');
  let last=0;
  for(const [i,entry] of rows.entries()){
    const {start,end,text}=entry??{},where=label+' 第 '+(i+1)+' 句';
    if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>=end||end>limit)
      throw Error(where+' 字幕需在 0–'+limit+' 帧以内，出点应晚于入点');
    if(start<last)throw Error(where+' 与同轨已有字幕交叠或次序不符，请移到空白区间');
    if(typeof text!=='string'||text.split('\n').some(l=>!l.trim())||/[\0\r]/.test(text))
      throw Error(where+' 需要不含空行的字幕文字');
    last=end;
  }
}
export function checkCaptions(film){
  const s={...captionDefaults,...film.captionStyle};
  if(!['top','middle','bottom'].includes(s.position)||!Number.isFinite(s.size)||s.size<1||s.size>20||
    !/^#[0-9a-f]{6}$/i.test(s.color)||typeof s.visible!=='boolean'||typeof s.box!=='boolean')
    throw Error('字幕样式需要有效颜色、位置与 1–20 的字号占比');
  checkCaptionTrack(film.captions,totalFrames(film),'全片');
  for(const shot of film.shots)checkCaptionTrack(shot.captions,shot.frames,shot.name);
}

// Within a dissolve both local tracks and the global track can be active at once.
export function captionSpans(film){
  const events=[];
  function add(rows,offset,shot=null){
    for(const row of rows??[]){
      const cue={...row,shot};
      events.push({at:offset+cue.start,cue,enter:true},{at:offset+cue.end,cue,enter:false});
    }
  }
  add(film.captions,0);
  for(const {index,shot,start} of shotRanges(film))add(shot.captions,start,index);
  const spans=[],active=new Set();
  let start=0;
  for(const {at,cue,enter} of events.sort((a,b)=>a.at-b.at)){
    if(at>start&&active.size){
      const text=[...active].map(c=>c.text).join('\n');
      spans.push({start,end:at,text,shot:active.values().next().value.shot});
    }
    if(enter)active.add(cue);else active.delete(cue);
    start=at;
  }
  return spans;
}

function seconds(value){
  const match=/^(?:(\d{2,}):)?([0-5]\d):([0-5]\d)[.,](\d{3})$/.exec(value);
  if(!match)throw Error('字幕时间格式应为 00:00:00,000 或 00:00.000');
  const [,h='0',m,s,ms]=match;
  return Number(h)*3600+Number(m)*60+Number(s)+Number(ms)/1000;
}

function plain(line){
  if(/<[^>]+>/.test(line))throw Error('此处仅导入纯文字，请先将字幕标签转换为文字');
  return line.replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&nbsp;','\u00a0').replaceAll('&amp;','&');
}

export function parseCaptions(source,fps){
  const blocks=source.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').trim().split(/\n(?:[ \t]*\n)+/);
  const vtt=/^WEBVTT(?:[ \t]|$)/.test(blocks[0]);
  if(vtt)blocks.shift();
  const rows=[];
  for(const block of blocks){
    if(vtt&&/^NOTE(?:\s|$)/.test(block))continue;
    const lines=block.split('\n');
    if(!lines[0].includes('-->'))lines.shift();
    const timing=/^(\S+)[ \t]+-->[ \t]+(\S+)$/.exec(lines.shift()?.trim());
    if(!timing)throw Error('需要 SRT 或 WebVTT 的纯文字时间段，暂不支持布局和样式指令');
    const [start,end]=timing.slice(1).map(t=>Math.round(seconds(t)*fps));
    rows.push({start,end,text:lines.map(plain).join('\n')});
  }
  if(!rows.length)throw Error('字幕文件中没有时间段');
  checkCaptionTrack(rows,Number.MAX_SAFE_INTEGER,'文件');
  return rows;
}

const pad=(v,n=2)=>String(v).padStart(n,'0');
function stamp(frame,fps,separator){
  const ms=Math.round(frame*1000/fps),s=Math.floor(ms/1000);
  return [Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(n=>pad(n)).join(':')+separator+pad(ms%1000,3);
}
function encodeCaptions(spans,fps,format,from,to){
  if(!['vtt','srt'].includes(format))throw Error('请选择 SRT 或 WebVTT');
  const vtt=format==='vtt',blocks=[];
  const time=f=>stamp(f-from,fps,vtt?'.':',');
  for(const {start,end,text} of spans){
    if(start>=to||end<=from)continue;
    const cue=time(Math.max(start,from))+' --> '+time(Math.min(end,to));
    const payload=text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
    blocks.push((vtt?'':(blocks.length+1)+'\n')+cue+'\n'+payload);
  }
  if(!blocks.length)return '';
  return (vtt?'WEBVTT\n\n':'')+blocks.join('\n\n')+'\n';
}

export function subtitleFile(film,format,from=0,to=totalFrames(film)){
  const text=encodeCaptions(captionSpans(film),film.fps,format,from,to);
  if(!text)throw Error('选区内没有字幕');
  return text;
}

export function subtitleFiles(film,from,to){
  const spans=captionSpans(film),files={};
  for(const format of ['srt','vtt']){
    const data=encodeCaptions(spans,film.fps,format,from,to);
    if(data)files['captions.'+format]=data;
  }
  return files;
}
