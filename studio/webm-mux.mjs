// WebM uses an EBML size marker and big-endian integers. Keep encoded payloads as Blob parts.
function bytes(value,width=1){
  while(value>=256**width)width++;
  const result=new Uint8Array(width);
  for(let i=width-1;i>=0;i--){result[i]=value&255;value=Math.floor(value/256);}
  return result;
}
function length(size){
  let n=1;
  while(size>=128**n-1)n++;
  const data=bytes(size,n);data[0]|=128>>(n-1);return data;
}
function tag(id,...parts){
  const body=new Blob(parts);
  return new Blob([bytes(id),length(body.size),body]);
}
const number=(id,v)=>tag(id,bytes(v));
function real(id,v){
  const b=new ArrayBuffer(8);new DataView(b).setFloat64(0,v);return tag(id,b);
}
const nano=1e9,millisecond=1e6,opusRate=48000;
const ebml=()=>tag(0x1a45dfa3,number(0x4286,1),number(0x42f7,1),number(0x42f2,4),number(0x42f3,8),
  tag(0x4282,'webm'),number(0x4287,4),number(0x4285,2));

function tracks(width,height,fps,head,skip){
  const video=tag(0xae,number(0xd7,1),number(0x73c5,1),number(0x83,1),number(0x9c,0),tag(0x86,'V_VP9'),
    number(0x23e383,Math.round(nano/fps)),number(0x55ee,1),
    tag(0xe0,number(0xb0,width),number(0xba,height),number(0x53c0,1)));
  const sound=tag(0xae,number(0xd7,2),number(0x73c5,2),number(0x83,2),number(0x9c,0),tag(0x86,'A_OPUS'),
    tag(0x63a2,head),number(0x56aa,Math.round(skip*nano/opusRate)),number(0x56bb,80000000),
    tag(0xe1,real(0xb5,opusRate),number(0x9f,2)));
  return tag(0x1654ae6b,video,sound);
}
function block(track,time,flags,data){
  return new Blob([new Uint8Array([128|track,time>>8,time&255,flags]),data]);
}
function picture(frame,base,previous){
  // VP9 alpha is a separately encoded monochrome frame in BlockAdditional, ID 1.
  const extra=tag(0x75a1,tag(0xa6,number(0xee,1),tag(0xa5,frame.alpha)));
  const items=[tag(0xa1,block(1,frame.ms-base,0,frame.data)),extra];
  if(!frame.key)items.push(tag(0xfb,bytes(previous-frame.ms,2)));
  return tag(0xa0,...items);
}
function audio(packet,base){
  if(!packet.trim)return tag(0xa3,block(2,packet.ms-base,128,packet.data));
  return tag(0xa0,tag(0xa1,block(2,packet.ms-base,0,packet.data)),tag(0x75a2,bytes(packet.trim,8)));
}
function cue(time,position){
  return tag(0xbb,number(0xb3,time),tag(0xb7,number(0xf7,1),number(0xf1,position)));
}

export function muxWebm({width,height,fps},frames,voice,sampleCount){
  const {head,packets}=voice;
  if(!frames[0]?.key||!head||!packets.length)throw Error('缺少 VP9 首帧或 Opus 编码信息');
  const skip=new DataView(head).getUint16(10,true);
  const coded=packets.reduce((n,p)=>n+p.samples,0),padding=coded-skip-sampleCount;
  if(padding<0||padding>=packets.at(-1).samples)throw Error('Opus 编码的时间范围与选区不符');
  packets.at(-1).trim=Math.round(padding*nano/opusRate);
  const info=tag(0x1549a966,number(0x2ad7b1,millisecond),real(0x4489,1000*frames.length/fps),
    tag(0x4d80,'Studio'),tag(0x5741,'SVG Live2D Studio'));
  const headers=tracks(width,height,fps,head,skip);
  const clusters=[],cues=[];
  let base=0,pos=info.size+headers.size,blocks=[],j=0,previous=0;
  function flush(){
    cues.push(cue(base,pos));
    const cluster=tag(0x1f43b675,number(0xe7,base),...blocks);
    clusters.push(cluster);pos+=cluster.size;blocks=[];
  }
  for(const frame of frames){
    while(j<packets.length&&packets[j].ms<frame.ms)blocks.push(audio(packets[j++],base));
    if(frame.key&&frame.ms>base){flush();base=frame.ms;}
    if(frame.ms-base>32767)throw Error('视频关键帧间距过大');
    blocks.push(picture(frame,base,previous));previous=frame.ms;
  }
  while(j<packets.length)blocks.push(audio(packets[j++],base));
  flush();
  const segment=tag(0x18538067,info,headers,...clusters,tag(0x1c53bb6b,...cues));
  return new Blob([ebml(),segment],{type:'video/webm'});
}
