import assert from 'node:assert/strict';
import test from 'node:test';
import {exportMedia} from './export-media.mjs';
import {mixRate,stereoPcm,waveBlocks,exportWave} from './export-wave.mjs';

function project(){
  const wav=stereoPcm(Float32Array.from({length:120},(_,i)=>Math.sin(i*.37)*.95));
  const clip={id:'tone',duration:60/mixRate,performance:{kind:'audio',uri:'tick'}};
  const forward={id:'a',clip:clip.id,start:.07,end:6.1251,enabled:true,rate:1.125,loop:true,weight:1,pan:.2,
    volume:2.5,offset:0,fadeIn:.0037,fadeOut:.1};
  const reverse={...forward,id:'b',start:.071003,offset:clip.duration,rate:-.9,pan:-.6,end:4.070000001,
    fadeIn:.031,fadeOut:.097,fadeCurve:'sine'};
  return {animation:{duration:8,layers:[forward,reverse],clips:[clip]},
    resources:{tick:{mime:'audio/wav',data:Buffer.from(wav).toString('base64')}}};
}

function check(model,options,block){
  const expect=exportWave(model,options),parts=waveBlocks(model,options,block);
  const {info}=parts.next().value;
  assert.equal(info.rate,mixRate);
  assert.equal(info.bytes,expect.length);
  assert.equal(info.frames,(expect.length-info.header.length)/4);
  const result=new Uint8Array(info.bytes);
  result.set(info.header);
  let pos=info.header.length;
  for(const {pcm} of parts){
    assert.ok(pcm.length<=4*block);
    result.set(pcm,pos);
    pos+=pcm.length;
  }
  assert.equal(pos,info.silent?info.header.length:info.bytes);
  assert.deepEqual(result,expect);
  return info;
}

test('原生声轨按绝对采样分片，跨过裁切、循环、反向和两类淡变时逐字节等同原 WAV',()=>{
  const model=project();
  for(const block of [1,7,64,1009]){
    const {silent}=check(model,{start:.06999999999,end:.10913},block);
    assert.equal(silent,false);
  }
  for(const block of [1997,2*mixRate]){
    check(model,{start:.07000001,end:6.132},block);
  }
});

test('整段与单个尾样本都保留，未启用、静音、无重叠和零音量不传输 PCM',()=>{
  const m=project();
  assert.equal(check(m,{start:.25,end:.25+1/mixRate},2).frames,1);
  assert.equal(check(m,{start:0,end:.07},5).silent,true);
  for(const reason of [{enabled:false},{muted:true},{volume:0},{weight:0}]){
    const silent=project();
    for(const layer of silent.animation.layers)Object.assign(layer,reason);
    assert.ok(check(silent,{start:.07,end:.78},13).silent);
  }
  const hours={animation:{duration:6*3600}};
  const [header,...body]=waveBlocks(hours);
  assert.equal(header.info.frames,hours.animation.duration*mixRate);
  assert.deepEqual(body,[]);
});

test('畸形片长、不足一个采样或多声道输入在送出头信息前拒绝',()=>{
  const m=project();
  for(const n of [0,-7,.1,NaN,Infinity])assert.throws(()=>waveBlocks(m,{},n).next(),/正整数/);
  for(const end of [0,1e-8,9,NaN])assert.throws(()=>waveBlocks(m,{end}).next(),/区间|容量/);
  assert.throws(()=>waveBlocks({animation:{duration:22370}}).next(),/容量/);
  const data=Buffer.from(m.resources.tick.data,'base64');
  data.writeUInt16LE(3,22);
  data.writeUInt32LE(6*mixRate,28);
  data.writeUInt16LE(6,32);
  m.resources.tick.data=data.toString('base64');
  assert.throws(()=>waveBlocks(m).next(),/多声道/);
});

test('网页整段 Blob 与命令行分块经过同一混音，等待接收确认并传播失败',async()=>{
  const m=project(),options={format:'wav',start:.13,end:2.13+1/mixRate};
  const blob=await exportMedia(m,options),received=[];
  let busy=false;
  const send=async part=>{
    assert.equal(busy,false);
    busy=true;
    await new Promise(resolve=>setImmediate(resolve));
    received.push(Buffer.from(part.info?.header??part.pcm));
    busy=false;
  };
  const stream=(output,opts=options)=>exportMedia(m,opts,undefined,undefined,undefined,output);
  await stream(send);
  assert.deepEqual(received.map(b=>b.length),[44,384000,4]);
  assert.deepEqual(Buffer.concat(received),Buffer.from(await blob.arrayBuffer()));
  await assert.rejects(()=>stream(({pcm})=>{if(pcm)throw Error('disk full');}),/disk full/);
  const controller=new AbortController();
  await assert.rejects(()=>stream(()=>controller.abort(),{...options,signal:controller.signal}),/取消/);
});

test('按帧截取混音 · 分段 PCM 拼回与原声逐字节相同，含反放循环与淡入淡出',()=>{
  const m=project();
  const full=exportWave(m).subarray(44);
  for(const fps of [60,24000/1001,30000/1001,60000/1001]){
    const last=Math.ceil(m.animation.duration*fps);
    const cuts=[0,1,3,7,28,61,123,124,last-1,last],chunks=[];
    for(let i=1;i<cuts.length;i++){
      const frameRange=cuts.slice(i-1,i+1);
      const clip=exportWave(m,{frameRange,fps});
      chunks.push(clip.subarray(44));
    }
    assert.deepEqual(Buffer.concat(chunks),Buffer.from(full));
  }
});
