import assert from 'node:assert/strict';
import test from 'node:test';
import {fox} from './example-fox.mjs';
import {mixRate,mixSamples,stereoPcm} from './export-wave.mjs';
import {sceneMix,sceneSample} from './scene-audio.mjs';
import {parseCaptions} from './scene-captions.mjs';
import {checkFilm,newFilm,newShot} from './scene-model.mjs';
import {checkBrowserZip,frameRows,scenePackage} from './scene-package.mjs';

function voice(){
  const pcm=new Float32Array(4*mixRate*2);
  for(let i=0;i<pcm.length;i++)pcm[i]=((i%953)/953-.5)*.8;
  return fox(Buffer.from(stereoPcm(pcm)));
}

test('只取一帧时不先混完整的六小时角色主轴',()=>{
  const model=voice(),short=newFilm(model,{fps:30});
  const expected=sceneMix(short,1,2);
  model.animation.duration=23000;
  const long=checkFilm(newFilm(model,{fps:30}));
  assert.equal(long.shots[0].frames,690000);
  assert.ok(expected.some(Boolean));
  assert.deepEqual(sceneMix(long,1,2),expected);
  const tail=sceneMix(long,689998,689999);
  assert.equal(tail.length,3200);
  assert.ok(tail.every(v=>v===0));
});

test('整段反放与分帧混音跨越声音块，出入点复用绝对采样',()=>{
  const model=voice(),fps=30000/1001;
  const layer=model.animation.layers[0];
  Object.assign(layer,{offset:3.9879,rate:-1.31,loop:true,fadeIn:.094,fadeOut:.163});
  const film=checkFilm(newFilm(model,{fps}));
  const expected=stereoPcm(mixSamples(model));
  const end=film.shots[0].frames;
  // The shot is rounded to frames. Compare up to the last complete frame of the authored track.
  const cut=sceneSample(end-1,fps);
  const pcm=stereoPcm(sceneMix(film,0,end-1));
  assert.deepEqual(pcm.subarray(44),expected.subarray(44,44+cut*4));
  for(const first of [0,58,59,60,61,end-2]){
    const samples=stereoPcm(sceneMix(film,first,first+1));
    assert.deepEqual(samples.subarray(44),expected.subarray(44+4*sceneSample(first,fps),44+4*sceneSample(first+1,fps)));
  }
});

test('单帧归零的双幕字幕与三种分数帧率、跨界命名、无字幕选区',()=>{
  for(const fps of [24000/1001,30000/1001,60000/1001]){
    const f=newFilm(null,{fps}),first=newShot(f,'一',17),second=newShot(f,'二',15);
    second.transition={kind:'dissolve',frames:7};
    f.shots=[first,second];
    first.captions=[{start:8,end:16,text:'A'}];
    second.captions=[{start:1,end:9,text:'B'}];
    f.captions=[{start:7,end:20,text:'<C> & D'}];
    const {manifest,subtitles}=scenePackage(checkFilm(f),13,14,true,2);
    assert.equal(manifest.supersample,2);
    assert.deepEqual(manifest.audio,{rate:48000,start:Math.round(13*48000/fps),end:Math.round(14*48000/fps)});
    for(const text of Object.values(subtitles))assert.deepEqual(parseCaptions(text,fps),[
      {start:0,end:1,text:'<C> & D\nA\nB'}]);
    assert.deepEqual(manifest.captionFiles,['captions.srt','captions.vtt']);
    assert.deepEqual(scenePackage(f,0,7,false).subtitles,{});
    assert.deepEqual(frameRows(f,10,13,14),[{name:'frame-000004.png',frame:13,time:13/fps}]);
    assert.throws(()=>frameRows(f,10,9,14),/帧索引/);
    assert.throws(()=>frameRows(f,10,10,26),/帧索引/);
    for(const interval of [[2,2],[1.5,3],[3,26],[-1,2]])assert.throws(()=>scenePackage(f,...interval,false));
  }
});

test('普通 ZIP 预留清单、音轨和字幕条目，过长 WAV 先失败',()=>{
  assert.doesNotThrow(()=>checkBrowserZip({start:3,end:65536}));
  assert.throws(()=>checkBrowserZip({start:3,end:65537}),/65533/);
  assert.throws(()=>checkBrowserZip({start:3,end:65536,captionFiles:['a','b']}),/65531/);
  const film=newFilm(null,{fps:1});
  film.shots[0].frames=23000;
  assert.throws(()=>scenePackage(film,0,23000,false),/WAV/);
  film.shots[0].frames=70000;
  assert.throws(()=>frameRows(film,0,0,70000),/分页/);
  assert.equal(frameRows(film,0,69999,70000)[0].name,'frame-070000.png');
});
