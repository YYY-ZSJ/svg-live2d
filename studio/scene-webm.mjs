import {mixRate} from './export-wave.mjs';
import {sceneMix} from './scene-audio.mjs';
import {muxWebm} from './webm-mux.mjs';

const usec=1e6;
function copy(chunk){
  const data=new Uint8Array(chunk.byteLength);chunk.copyTo(data);return data;
}
function encoding(Encoder,config,output){
  let failed;
  const instance=new Encoder({output,error:e=>{failed=e;}});
  instance.configure(config);
  return {
    write(frame,options){
      try{if(failed)throw failed;instance.encode(frame,options);}finally{frame.close();}
    },
    async flush(){if(failed)throw failed;await instance.flush();},
    close(){if(instance.state!=='closed')instance.close();}
  };
}
async function encodeOpus(samples){
  const packets=[],voice={packets};
  const config={codec:'opus',numberOfChannels:2,sampleRate:mixRate,bitrate:192000};
  const enc=encoding(AudioEncoder,config,(chunk,meta)=>{
    if(meta?.decoderConfig?.description)voice.head=new Uint8Array(meta.decoderConfig.description).slice().buffer;
    packets.push({data:copy(chunk),ms:Math.round(chunk.timestamp/1000),samples:Math.round(chunk.duration*mixRate/usec)});
  });
  try{
    for(let i=0;i<samples.length/2;i+=mixRate){
      const data=samples.subarray(2*i,2*(i+mixRate));
      enc.write(new AudioData({format:'f32',timestamp:Math.round(i*usec/mixRate),data,
        numberOfChannels:2,numberOfFrames:data.length/2,sampleRate:mixRate}));
    }
    await enc.flush();return voice;
  }finally{enc.close();}
}

// Feed opacity directly as the luma plane. RGB conversion would turn transparent pixels into grey.
function split(canvas){
  const {width,height}=canvas,size=width*height;
  const {data}=canvas.getContext('2d').getImageData(0,0,width,height);
  const alpha=new Uint8Array(size+2*Math.ceil(width/2)*Math.ceil(height/2));alpha.fill(128,size);
  for(let i=0;i<size;i++){
    const p=i*4;
    alpha[i]=data[p+3];data[p+3]=255;
  }
  // Supply edge colour to empty neighbours in a chroma cell before 4:2:0 subsampling.
  for(let y=0;y<height-1;y+=2)for(let x=0;x<width-1;x+=2){
    const i=y*width+x,j=i+width;
    if(alpha[i]&&alpha[i+1]&&alpha[j]&&alpha[j+1])continue;
    if(!(alpha[i]||alpha[i+1]||alpha[j]||alpha[j+1]))continue;
    const src=alpha[i]?i:alpha[i+1]?i+1:alpha[j]?j:j+1;
    for(const k of [i,i+1,j,j+1])if(!alpha[k])data.copyWithin(4*k,4*src,4*src+3);
  }
  return {color:data,alpha};
}

function videoEncoder(film,frames,kind){
  const {width,height,fps}=film;
  const bitrate=Math.round(Math.max(500000,width*height*fps*(kind==='alpha'?.16:.34)));
  return encoding(VideoEncoder,{codec:'vp09.00.41.08',width,height,framerate:fps,bitrate,
    hardwareAcceleration:'prefer-software'},chunk=>{
    frames.set(chunk.timestamp,{key:chunk.type==='key',data:copy(chunk)});
  });
}
async function encodePictures(film,stage,start,end,transparent,progress,supersample){
  const {width,height,fps}=film,colors=new Map(),alphas=new Map();
  const rgb=videoEncoder(film,colors,'color'),mask=videoEncoder(film,alphas,'alpha');
  const chunkFrames=Math.round(fps);
  try{
    for(let i=0;i<end-start;i++){
      const canvas=await stage.pixels(start+i,transparent,false,supersample);
      const {color,alpha}=split(canvas),timestamp=Math.round(i*usec/fps);
      const init={timestamp,duration:Math.round((i+1)*usec/fps)-timestamp,codedWidth:width,codedHeight:height};
      const options={keyFrame:i%(chunkFrames*2)===0};
      rgb.write(new VideoFrame(color,{...init,format:'RGBA'}),options);
      mask.write(new VideoFrame(alpha,{...init,format:'I420',colorSpace:{fullRange:true,matrix:'bt709'}}),options);
      if((i+1)%chunkFrames===0||i===end-start-1)await Promise.all([rgb.flush(),mask.flush()]);
      await progress(i+1);
    }
  }finally{rgb.close();mask.close();}
  return Array.from({length:end-start},(_,i)=>{
    const time=Math.round(i*usec/fps),a=alphas.get(time),c=colors.get(time);
    if(!a||!c)throw Error('VP9 编码器丢失了第 '+i+' 帧');
    return {data:c.data,alpha:a.data,key:a.key&&c.key,ms:Math.round(time/1000)};
  });
}

export async function browserMovie(film,stage,start,end,transparent,progress,supersample=1){
  if(!globalThis.AudioEncoder||!globalThis.VideoEncoder)throw Error('当前浏览器不支持 WebCodecs，请用下方命令导出 WebM');
  const samples=sceneMix(film,start,end),voice=await encodeOpus(samples);
  const pictures=await encodePictures(film,stage,start,end,transparent,progress,supersample);
  return muxWebm(film,pictures,voice,samples.length/2);
}
