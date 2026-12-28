import test from 'node:test';
import assert from 'node:assert/strict';
import {readWav,mouthKeys} from './performance-wav.mjs';
import {soundCommand,voiceTakeCommand} from './performance-clips.mjs';
import {timelinePeaks} from './audio-peaks.mjs';
import {exportWave} from './export-wave.mjs';
import {documentSession} from './model.mjs';
import {blankProject} from './project-settings.mjs';
import {sampleMotion} from './motion-runtime.mjs';
import {resourceInfo} from './resource-commands.mjs';
import {planVoices,scheduleGain} from './audio-schedule.mjs';
import {voicePositions} from './performance-audio.mjs';

function wave({bits=16,code=1,channels=2,rate=8000,frames=rate,ext=false,sample=i=>i<rate/4||i>rate*.75?0:Math.sin(i*.2)*.6}={}){
  const width=bits/8,bytes=frames*channels*width,fmt=ext?40:16,begin=38+fmt,data=Buffer.alloc(begin+bytes+bytes%2);
  data.write('RIFF');data.writeUInt32LE(data.length-8,4);data.write('WAVEJUNK',8);data.writeUInt32LE(1,16);
  data.write('fmt ',22);data.writeUInt32LE(fmt,26);data.writeUInt16LE(ext?65534:code,30);data.writeUInt16LE(channels,32);
  data.writeUInt32LE(rate,34);data.writeUInt32LE(rate*channels*width,38);data.writeUInt16LE(width*channels,42);data.writeUInt16LE(bits,44);
  if(ext){data.writeUInt16LE(22,46);data.writeUInt16LE(bits,48);data.writeUInt16LE(code,54);data.set([0,0,0,0,16,0,128,0,0,170,0,56,155,113],56);}
  data.write('data',begin-8);data.writeUInt32LE(bytes,begin-4);
  for(let i=0;i<frames;i++)for(let ch=0;ch<channels;ch++){
    const value=sample(i)*(ch%2?-1:1),p=begin+(i*channels+ch)*width;
    if(code===3)data.writeFloatLE(value,p);else if(bits===8)data[p]=Math.round(value*128)+128;else data.writeIntLE(Math.round(value*2**(bits-1)),p,width);
  }
  return data;
}
const near=(a,b,epsilon=1e-8)=>assert.ok(Math.abs(a-b)<=epsilon,a+' ≠ '+b);
function setup(){
  const model=blankProject('音量测试',100,100),s=documentSession(model);
  for(const id of ['jaw','brow'])s.dispatch({op:'param.set',id,value:{min:0,max:1,default:0}});
  return s;
}
test('integer, float, extensible and padded WAVs use squared channel energies and preserve silence',()=>{
  for(const [bits,code,ext] of [[8,1,false],[16,1,false],[24,1,false],[32,1,false],[32,3,false],[24,1,true],[32,3,true]]){
    const wav=readWav(wave({bits,code,ext})),keys=mouthKeys(wav,{fps:20,attack:0,release:0},0,1);
    assert.equal(wav.channels,2);assert.equal(wav.duration,1);assert.equal(keys.length,21);
    for(const t of [0,2,18,20])assert.equal(keys[t][1],0);
    assert.equal(keys[10][1],1);near(wav.sample(2700,0),-wav.sample(2700,1),1/128);
  }
  const broken=wave();broken.writeUInt32LE(12345678,4);assert.throws(()=>readWav(broken),/长度/);
  const nonfinite=wave({code:3,bits:32,sample:()=>NaN});assert.throws(()=>mouthKeys(readWav(nonfinite),{},0,1),/非有限/);
  const abrupt=readWav(wave({sample:i=>i<4000?0:.5}));
  const fast=mouthKeys(abrupt,{fps:20,window:.005,attack:0,release:0},0,1),slow=mouthKeys(abrupt,{fps:20,window:.005,attack:.2},0,1);
  assert.ok(slow[11][1]>0&&slow[11][1]<fast[11][1]);assert.deepEqual(slow.at(-1),[1,0,'linear']);
});

test('expressions reuse ordered clip blending, captured authored parameters and history',()=>{
  const s=setup(),m=s.model;
  for(const [id,values] of [['happy',{jaw:.5,brow:.8}],['raise',{brow:.6}]])s.dispatch({op:'expression-set',id,values});
  s.dispatch({op:'motion-layer',id:'face',clip:'happy',start:0,end:1,weight:.5,fadeIn:.25});
  s.dispatch({op:'motion-layer',id:'accent',clip:'raise',start:0,end:1,weight:.25,mode:'add'});
  near(sampleMotion(m,0).brow,.15);near(sampleMotion(m,.5).brow,.55);near(sampleMotion(m,.5).jaw,.25);
  s.dispatch({op:'expression-set',id:'happy',values:{brow:.4,jaw:.9}});near(sampleMotion(m,.5).brow,.35);
  s.dispatch({op:'undo'});near(sampleMotion(m,.5).brow,.55);s.dispatch({op:'redo'});near(sampleMotion(m,.5).jaw,.45);
  assert.throws(()=>s.dispatch({op:'expression-set',id:'raise',values:{bad:1}}));
  assert.equal(documentSession(JSON.parse(JSON.stringify(m))).model.animation.clips[0].performance.kind,'expression');
});

test('one reversible recording transaction, mutable generated keys, resources, sampling, reverse stereo mix and offsets',()=>{
  const s=setup(),m=s.model,bytes=wave(),original=readWav(bytes),uri='audio/test.wav';
  s.dispatch(voiceTakeCommand(m,{id:'voice',uri,data:bytes.toString('base64'),parameter:'jaw',start:.25,settings:{fps:20,attack:0,release:0}}));
  assert.deepEqual(resourceInfo(m,uri).references,['动画片段 voice']);
  assert.throws(()=>s.dispatch({op:'resource-remove',uri}));const revision=m.revision;
  assert.throws(()=>s.dispatch({op:'resource-set',uri,data:wave({sample:()=>0}).toString('base64'),mime:'audio/wav'}));
  assert.equal(m.revision,revision);near(sampleMotion(m,.75).jaw,1);
  s.dispatch({op:'motion-key',clip:'voice',name:'jaw',time:.5,value:.4});near(sampleMotion(m,.75).jaw,.4);
  const first=readWav(exportWave(m,{end:1.5}));assert.equal(first.frames,72000);
  for(const i of [100,2200,6300])for(const c of [0,1])near(first.sample(12000+6*i,c),original.sample(i,c),1/32768);
  s.dispatch({op:'motion-layer',id:'back',clip:'voice',start:.25,end:1.25,rate:-1,offset:1,weight:.5,loop:false});
  const mix=readWav(exportWave(m,{start:.25,end:1.25})),v=voicePositions(m,.65);near(v[0].clipTime,.4);near(v[1].clipTime,.6);
  for(const i of [630,2400,5001,6911])for(const c of [0,1])near(mix.sample(6*i,c),original.sample(i,c)+.5*original.sample(7999-i,c),1/32768);
  for(let i=0;i<3;i++)s.dispatch({op:'undo'});assert.ok(!m.resources?.[uri]);assert.equal(m.animation.clips?.length??0,0);
  for(let i=0;i<3;i++)s.dispatch({op:'redo'});assert.deepEqual(exportWave(documentSession(structuredClone(m)).model,{start:.25,end:1.25}),exportWave(m,{start:.25,end:1.25}));
});

test('A05 · 双轨瞬变抵消后按实际立体声混音定位脚步峰，区间偏移正确',()=>{
  const s=setup(),m=s.model;
  for(const sign of [-1,1]){
    const data=wave({sample:i=>i===1680?.82*sign:i===3267?.32:0}).toString('base64');
    s.dispatch(voiceTakeCommand(m,{id:sign===1?'one':'two',uri:'audio/'+sign+'.wav',data,parameter:'jaw',start:.25}));
  }
  const peaks=timelinePeaks(m,540,.375,1);
  const loud=peaks.reduce((a,b)=>a.value>=b.value?a:b);
  near(loud.time,.25+3267/8000);near(loud.value,.64,1/16384);
  assert.equal(peaks.filter(p=>p.time<.5&&p.value).length,0);
  const mixed=readWav(exportWave(m));
  near(mixed.sample(Math.round(loud.time*mixed.rate),0),loud.value);
});

test('A05 · 无口型参数的单声道与双声道音效，左右平衡、音量和静音与波形一致',()=>{
  for(const channels of [1,2]){
    const m=blankProject('独立声音',100,100),s=documentSession(m);
    const data=wave({channels,rate:48000,frames:24000,sample:i=>i===7200?.5:0}).toString('base64');
    const take={id:'step',uri:'steps.wav',start:.25,data,volume:1.5,pan:.5};
    const original=structuredClone(m.animation);
    s.dispatch(soundCommand(m,take));
    assert.deepEqual(m.animation.clips[0].tracks,{});assert.deepEqual(Object.keys(m.rig.parameters),[]);
    const v=voicePositions(m,.4)[0];near(v.clipTime,.15);near(v.weight,1.5);near(v.pan,.5);
    const samples=readWav(exportWave(m,{start:.25,end:.75}));
    near(samples.sample(7200,0),.375);near(samples.sample(7200,1),channels===1?.75:-.75);
    const peak=timelinePeaks(m,640,.25,.75).reduce((p,q)=>q.value>p.value?q:p);
    near(peak.time,.4);near(peak.value,.75);
    assert.throws(()=>s.dispatch({op:'resource-remove',uri:take.uri}),/动画片段 step/);
    assert.throws(()=>s.dispatch({op:'motion-layer',id:v.id,pan:1.1}),/左右平衡/);
    assert.throws(()=>s.dispatch({op:'motion-layer',id:v.id,volume:-.01}),/左右平衡/);
    s.dispatch({op:'motion-layer',id:v.id,muted:true});
    assert.deepEqual(voicePositions(m,.4),[]);
    assert.ok(timelinePeaks(m,360,.25,.75).every(p=>p.value===0));
    s.dispatch({op:'undo'});s.dispatch({op:'undo'});
    assert.deepEqual(m.animation,original);assert.equal(m.resources?.[take.uri],undefined);
  }
});

test('A05 · 录音静音不影响口形，复用 WAV 资源不重复导入，坏文件和不匹配的资源回退',()=>{
  const m=blankProject('原声复用',100,100),s=documentSession(m);
  s.dispatch({op:'param.set',id:'open',value:{min:0,max:1,default:0}});
  const uri='voice.wav',data=wave().toString('base64');
  s.dispatch(voiceTakeCommand(m,{id:'words',uri,data,parameter:'open'}));
  const pose=sampleMotion(m,.5);assert.ok(pose.open>.5);
  s.dispatch({op:'motion-layer',id:'words-take',muted:true});
  assert.equal(voicePositions(m,.5).length,0);assert.deepEqual(sampleMotion(m,.5),pose);
  s.dispatch(soundCommand(m,{id:'repeat',uri,data,start:1}));
  assert.equal(Object.keys(m.resources).length,1);
  assert.equal(voicePositions(m,1.5)[0].id,'repeat-sound');
  assert.throws(()=>soundCommand(m,{id:'new',uri,data:wave({rate:16000}).toString('base64')}),/同名资源/);
  const before=structuredClone(m);
  assert.throws(()=>s.dispatch({op:'audio-clip',id:'missing',uri:'missing.wav'}));
  assert.deepEqual(m,before);
});

test('A05 · 仅 5 毫秒的脚步声排到绘图帧之间，随音频时钟淡变、定位和反放',()=>{
  const m=blankProject('脚步',120,100),s=documentSession(m);
  const data=wave({channels:1,rate:48000,frames:240,sample:i=>i===0?.5:0}).toString('base64');
  s.dispatch(soundCommand(m,{id:'clack',uri:'clack.wav',start:.21,data}));
  assert.deepEqual(planVoices(m,.05,.15),[]);
  const [plan]=planVoices(m,.10,.15);
  near(plan.delay,.11);near(plan.v.position,0);near(plan.v.weight,1);
  assert.deepEqual(voicePositions(m,.1),[]);assert.deepEqual(voicePositions(m,.22),[]);
  const rendered=readWav(exportWave(m));
  near(rendered.sample(10080,0),.5);near(rendered.sample(10079,0),0);
  for(const fadeCurve of ['linear','sine']){
    s.dispatch({op:'motion-layer',id:'clack-sound',fadeIn:.002,fadeOut:.002,fadeCurve,volume:2,rate:-1,offset:.005});
    const [active]=planVoices(m,.211);
    near(active.delay,0);near(active.v.position,.001);near(active.v.weight,1);
    const values=[],record=(v,t)=>values.push([t,v]);
    scheduleGain({setValueAtTime:record,linearRampToValueAtTime:record},active,2);
    near(values[0][0],2);near(values[0][1],1);near(values.at(-1)[0],2.004);near(values.at(-1)[1],0);
    for(let i=1;i<values.length;i++){
      const [x,a]=values[i-1],[y,b]=values[i];
      assert.ok(y>x&&y<=2.004+1e-10);
      const middle=.211+(y+x)/2-2;
      near(voicePositions(m,middle)[0].weight,(a+b)/2,.00055);
    }
  }
});

test('A05 · 48 kHz 时起点恰为整数样本，截取时保留起音且不延长尾音',()=>{
  const data=wave({channels:1,rate:48000,frames:1440,sample:i=>i===0?.5:.25}).toString('base64');
  for(const at of [.07,.14,.17,.28,.34,.57]){
    const m=blankProject('样本边界',100,100),s=documentSession(m);
    s.dispatch(soundCommand(m,{id:'hit',uri:'hit.wav',start:at,data}));
    for(const start of [0,.01,.03,.047]){
      const mix=readWav(exportWave(m,{start,end:at+.04})),first=Math.round((at-start)*48000);
      for(const [offset,value] of [[-1,0],[0,.5],[1,.25],[1439,.25],[1440,0]])
        near(mix.sample(first+offset,0),value);
    }
  }
});
