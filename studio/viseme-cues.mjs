export const mouthChannels=['open','wide','round','closed'];
const lips=[0,0,0,1];
export const mouthShapes={
  A:[1,.35,0,0],I:[.36,1,0,0],U:[.32,.08,1,0],E:[.55,.75,0,0],O:[.8,.12,.8,0],
  M:lips,B:lips,P:lips,CH:[.13,.56,0,0],FV:[.09,.36,0,.28],L:[.46,.48,.06,0],sil:[0,0,0,0]
};
const rhubarb={A:'M',B:'CH',C:'E',D:'A',E:'O',F:'U',G:'FV',H:'L',X:'sil'};
const nonnegative=n=>Number.isFinite(n)&&n>=0;
export const visemeFormat='svg-live2d.visemes';

function numeric(text,row){
  if(!/^(?:\d+\.?\d*|\.\d+)(?:[Ee][+-]?\d+)?$/.test(text))throw Error('口形第 '+row+' 行需要数字');
  return Number(text);
}

function parseText(text){
  const data=text.trim();
  if(/^[\[{]/.test(data))return JSON.parse(data);
  const lines=data.split(/\r?\n/);
  if(!lines[0].includes(',')){
    const points=lines.map((line,i)=>{
      const pair=line.trim().split('\t');
      if(pair.length!==2)throw Error('需要原生 JSON、time,shape 表格或 Rhubarb TSV');
      return {start:numeric(pair[0],i+1),value:pair[1]};
    });
    const last=points.pop();
    if(!['X','A'].includes(last.value))throw Error('Rhubarb TSV 最后一行应为时长和 X 或 A');
    return {mouthCues:points.map((p,i)=>({...p,end:points[i+1]?.start??last.start})),metadata:{duration:last.start}};
  }
  const cells=line=>line.split(',').map(s=>s.trim());
  const fields=cells(lines.shift()),allowed=['time','shape',...mouthChannels,'curve'];
  if(!fields.includes('time')||!fields.includes('shape')||new Set(fields).size!==fields.length||fields.some(k=>!allowed.includes(k)))
    throw Error('口形表头须包括 time,shape，可选 open,wide,round,closed,curve');
  return lines.map((line,i)=>{
    const values=cells(line),cue={};
    if(values.length!==fields.length)throw Error('口形第 '+(i+2)+' 行列数不符');
    fields.forEach((k,j)=>{if(values[j])cue[k]=['shape','curve'].includes(k)?values[j]:numeric(values[j],i+2);});
    return cue;
  });
}

// Rhubarb letters are not vowel labels. Its TSV terminator is a length, not a final sound.
function intervalCues(rows,transition){
  if(!Array.isArray(rows)||!rows.length)throw Error('缺少 Rhubarb 时间段');
  if(!nonnegative(transition))throw Error('过渡时间应为非负秒数');
  const cues=[];
  function add(time,shape){
    const last=cues.at(-1);
    if(last?.shape===shape)return;
    if(last&&transition){
      const at=time-Math.min(transition,(time-last.time)/2);
      if(at>last.time&&at<time)cues.push({time:at,shape:last.shape,curve:'smooth'});
    }
    cues.push({time,shape,curve:'step'});
  }
  let previous=0;
  for(const {start,end,value} of rows){
    if(!nonnegative(start)||!Number.isFinite(end)||start<previous||end<=start)throw Error('Rhubarb 时间段无效或重叠');
    if(typeof value!=='string'||!Object.hasOwn(rhubarb,value))throw Error('未知 Rhubarb 口形 '+value);
    if(start>previous)add(previous,'sil');
    add(start,rhubarb[value]);
    previous=end;
  }
  add(previous,'sil');
  return cues;
}

function keyTracks(rows,duration){
  if(!rows.length)throw Error('需要按时间排列的口形');
  const tracks=Object.fromEntries(mouthChannels.map(k=>[k,[]]));
  let previous=-1;
  function append({time,shape,curve='smooth',...overrides}){
    if(!nonnegative(time)||time<=previous||time>duration)throw Error('口形时刻须递增且位于片段内');
    if(typeof shape!=='string'||!Object.hasOwn(mouthShapes,shape))throw Error('未知口形 '+shape);
    for(const key of Object.keys(overrides))if(!mouthChannels.includes(key))throw Error('未知口形通道 '+key);
    mouthChannels.forEach((k,i)=>{
      const value=Object.hasOwn(overrides,k)?overrides[k]:mouthShapes[shape][i];
      if(!nonnegative(value)||value>1)throw Error('口形值须在 0–1 之间 '+k);
      tracks[k].push([time,value,curve]);
    });
    previous=time;
  }
  if(rows[0].time>0)append({time:0,shape:'sil'});
  for(const row of rows)append(row);
  if(previous<duration)append({time:duration,shape:'sil'});
  return tracks;
}

export function readVisemes(input,{duration,transition=.04}={}){
  const source=typeof input==='string'?parseText(input):input;
  const native=Array.isArray(source),archive=source?.format===visemeFormat;
  if(!native&&!archive&&!source?.mouthCues)throw Error('无法识别口形序列');
  if(archive&&(source.version!==1||!source.tracks||mouthChannels.some(k=>!source.tracks[k]?.length)))throw Error('需要版本 1 的四轨口形文件');
  const length=archive?source.duration:source?.metadata?.duration;
  if((length!==undefined||archive)&&!(Number.isFinite(length)&&length>0))throw Error('源文件时长无效');
  duration??=length??source?.mouthCues?.at(-1)?.end;
  if(!(Number.isFinite(duration)&&duration>0))throw Error('请指定口形片段的时长');
  if(archive&&length!==duration)throw Error('四轨文件与目标时长不同，请先核对录音');
  if(length>duration)throw Error('口形文件比目标片段长');
  if(archive)return {duration,source:'Studio 四轨',tracks:source.tracks};
  const cues=native?source:intervalCues(source.mouthCues,transition);
  if(!native&&source.mouthCues.at(-1).end>length)throw Error('Rhubarb 时间段超出标注时长');
  return {duration,source:native?'Studio 时间戳':'Rhubarb',tracks:keyTracks(cues,duration)};
}
