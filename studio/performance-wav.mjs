const channelLimit=8;
export const envelopeDefaults={fps:24,window:.04,floor:.02,reference:.32,attack:.025,release:.075};

export function envelopeSettings(input={}) {
  const options={...envelopeDefaults,...input};
  for(const key of Object.keys(options))if(!Object.hasOwn(envelopeDefaults,key))throw Error('未知音量设置 '+key);
  const {fps,window,floor,reference,attack,release}=options;
  if(!Number.isInteger(fps)||fps<1||fps>120)throw Error('口型采样率应为 1–120 帧/秒');
  if(!Number.isFinite(window)||window<.005||window>.3)throw Error('音量窗口应为 0.005–0.3 秒');
  if(!Number.isFinite(floor)||!Number.isFinite(reference)||floor<0||reference>1||floor>=reference)throw Error('请设置 0 ≤ 底噪 < 满张音量 ≤ 1');
  if(![attack,release].every(n=>Number.isFinite(n)&&n>=0&&n<=2))throw Error('响应时间应为 0–2 秒');
  return options;
}

export function readWav(bytes) {
  const data=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const tag=at=>String.fromCharCode(...bytes.subarray(at,at+4));
  const u16=at=>data.getUint16(at,true),u32=at=>data.getUint32(at,true);
  if(bytes.length<12||tag(0)!=='RIFF'||tag(8)!=='WAVE')throw Error('需要小端 RIFF/WAVE 音频');
  const end=8+u32(4);
  if(end>bytes.length||end<12)throw Error('WAV 文件长度损坏');
  let fmt,body;
  for(let at=12;at<end;){
    if(at+8>end)throw Error('WAV 块头不完整');
    const type=tag(at),size=u32(at+4),begin=at+8;
    if(begin+size>end)throw Error('WAV 数据块越界');
    if(type==='fmt '){if(fmt)throw Error('WAV 含多个格式块');fmt={begin,size};}
    if(type==='data'){if(body)throw Error('当前支持单一 WAV 音频数据块');body={begin,size};}
    at=begin+size+(size%2);
  }
  if(!fmt||fmt.size<16||!body||!body.size)throw Error('WAV 缺少有效格式或采样数据');
  const p=fmt.begin,channels=u16(p+2),rate=u32(p+4),stride=u16(p+12),bits=u16(p+14);
  let code=u16(p);
  if(code===65534){
    const tail=[0,0,0,0,16,0,128,0,0,170,0,56,155,113];
    if(fmt.size<40||u16(p+16)<22||u16(p+18)!==bits||tail.some((v,i)=>v!==bytes[p+26+i]))throw Error('不支持此扩展 WAV 子格式');
    code=u16(p+24);
  }
  if(!((code===1&&[8,16,24,32].includes(bits))||(code===3&&bits===32)))throw Error('当前支持整数 PCM 8/16/24/32 或 32 位浮点 WAV');
  if(!channels||channels>channelLimit||!rate||rate>192000||stride!==channels*bits/8||u32(p+8)!==rate*stride||body.size%stride)throw Error('WAV 声道数、采样率或块对齐无效');
  function sample(frame,channel) {
    const pos=body.begin+frame*stride+channel*(bits/8);
    if(code===3){const v=data.getFloat32(pos,true);if(!Number.isFinite(v))throw Error('WAV 含非有限浮点采样');return Math.max(-1,Math.min(1,v));}
    if(bits===8)return (bytes[pos]-128)/128;
    if(bits===16)return data.getInt16(pos,true)/32768;
    if(bits===24)return ((bytes[pos]|bytes[pos+1]<<8|bytes[pos+2]<<16)<<8>>8)/8388608;
    return data.getInt32(pos,true)/2147483648;
  }
  const frames=body.size/stride;
  return {channels,rate,bits,frames,duration:frames/rate,sample};
}

const recorded=new WeakMap();
export function resourceWav(resource) {
  if(!resource||!/^audio\/(?:x-)?(?:wav|wave)$/i.test(resource.mime))throw Error('请选工程中的 WAV 资源');
  const cached=recorded.get(resource);
  if(cached&&cached.data===resource.data)return cached.wav;
  const wav=readWav(Uint8Array.from(atob(resource.data),ch=>ch.charCodeAt(0)));
  recorded.set(resource,{data:resource.data,wav});return wav;
}

export function mouthKeys(wav,options,closed,open) {
  const {fps,window,floor,reference,attack,release}=envelopeSettings(options);
  if(!Number.isFinite(closed)||!Number.isFinite(open)||closed===open)throw Error('闭口和张口值必须不同');
  const energy=i=>{let sum=0;for(let c=0;c<wav.channels;c++)sum+=wav.sample(i,c)**2;return sum/wav.channels;};
  let sum=0,lo=0,hi=0,amount=0;
  const keys=[];
  for(let tick=0;tick<Math.ceil(wav.duration*fps);tick++){
    const t=tick/fps,first=Math.max(0,Math.floor((t-window/2)*wav.rate)),last=Math.min(wav.frames,Math.ceil((t+window/2)*wav.rate));
    // Consecutive RMS windows can overlap or leave an unsampled gap.
    while(lo<first&&lo<hi)sum-=energy(lo++);
    if(hi<first){lo=hi=first;sum=0;}
    while(hi<last)sum+=energy(hi++);
    const rms=Math.sqrt(Math.max(0,sum)/(last-first)),target=Math.max(0,Math.min(1,(rms-floor)/(reference-floor)));
    const tau=target>amount?attack:release;
    amount=tick===0||tau===0?target:amount+(target-amount)*(-Math.expm1(-1/(fps*tau)));
    keys.push([t,closed+(open-closed)*amount,'linear']);
  }
  keys.push([wav.duration,closed,'linear']);
  return keys;
}

export function audioClip(clip){
  const kind=clip?.performance?.kind;
  return kind==='audio'||kind==='wav-envelope';
}

// Balance keeps each existing channel on its own side, identical in preview and PCM export.
export const stereoBalance=(pan=0)=>[1-Math.max(0,pan),1+Math.min(0,pan)];
