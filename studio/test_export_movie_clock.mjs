import test from 'node:test';
import assert from 'node:assert/strict';
import {movieClock,exportCount,exportSamples} from './export-media.mjs';
import {mixRate,mixSamples} from './export-wave.mjs';

test('流式 MP4 · 与原帧序列共享半开时钟，非整帧结尾按 48000 Hz 声轨对齐',()=>{
  for(const fps of [1,11.97,12,23.976,24000/1001,29.97,59.94,120]){
    const start=.067,end=3.12928,opts={fps,start,end};
    const ticks=exportSamples(4,opts),clock=movieClock(4,opts);
    assert.equal(clock.count,ticks.length);
    assert.equal(clock.rate,mixRate);
    assert.equal(clock.ticks,Math.round((end-start)*mixRate));
    for(const [i,t] of ticks.entries())assert.equal(clock.start+i/clock.fps,t);
  }
});

test('非零起点 · 以采样时刻判断开区间终点，消除浮点相减带来的重复帧',()=>{
  for(const [start,fps,n] of [[.49,60,1],[5.93,60,1],[600.125,48000,17],[43200.61,24000/1001,139]]){
    const end=start+n/fps,opts={start,end,fps};
    const samples=exportSamples(end,opts);
    assert.equal(samples.length,n);
    assert.equal(movieClock(end,opts).count,n);
    assert.ok(samples.every((t,i)=>t===start+i/fps&&t<end));
    assert.deepEqual(exportSamples(end,{...opts,includeEnd:true}),[...samples,end]);
    assert.throws(()=>exportCount(end,{...opts,end:end+1/fps}),/区间/);
  }
});

test('分段输出 · 拼接点仅由下一段采样，保留足够一个 PCM 采样的尾帧',()=>{
  const start=.49,fps=60,cut=start+1/fps,end=cut+1/fps+1/mixRate;
  const first={start,end:cut,fps},second={start:cut,end,fps};
  assert.deepEqual([...exportSamples(end,first),...exportSamples(end,second)],[start,cut,cut+1/fps]);
  const a=movieClock(end,first),b=movieClock(end,second);
  assert.deepEqual([a.count,a.ticks,b.count,b.ticks],[1,800,2,801]);
  assert.equal(a.ticks+b.ticks,movieClock(end,{start,end,fps}).ticks);
});

test('真实尾段 · 多出一个可表示值时保留图像帧，MP4 不得吞掉未满采样的尾段',()=>{
  const end=1+Number.EPSILON;
  assert.deepEqual(exportSamples(end,{fps:1}),[0,1]);
  assert.deepEqual(exportSamples(end,{fps:1,includeEnd:true}),[0,1,end]);
  assert.throws(()=>movieClock(end,{fps:1}),/尾帧/);
  assert.throws(()=>exportCount(1,{fps:1,end}),/区间/);
  assert.deepEqual(exportSamples(1-Number.EPSILON/2,{fps:1}),[0]);
});

test('流式 MP4 · 不分配时间数组，不继承 ZIP 数量限制',()=>{
  assert.equal(movieClock(3600,{fps:60}).count,216000);
  assert.throws(()=>exportCount(3600,{fps:60}),/65534/);
  assert.equal(movieClock(21845,{fps:3}).count,65535);
  assert.throws(()=>mixSamples({animation:{duration:22370}}),/WAV/);
  assert.equal(exportCount(65534,{fps:1}),65534);
});

test('流式 MP4 · 拒绝不可表示时间、零长末包、手动姿态和重复终帧',()=>{
  for(const options of [{fps:Infinity},{fps:NaN},{fps:0},{fps:48001},{fps:1,start:0,end:1.0000001},
    {start:2,end:1},{start:0,end:3.1},{includeEnd:true},{pose:{}},{time:0}])
    assert.throws(()=>movieClock(3,options));
  assert.throws(()=>movieClock(Infinity,{end:1}));
  assert.throws(()=>movieClock(1e16+10,{start:1e16,fps:24}),/相邻帧/);
  assert.throws(()=>exportSamples(1e16+10,{start:1e16,fps:24}),/相邻帧/);
  assert.throws(()=>movieClock(Number.MAX_SAFE_INTEGER,{fps:1}));
  assert.throws(()=>movieClock(Number.MAX_SAFE_INTEGER,{fps:60}));
});

test('从整片按帧截取 · 单帧、分数帧率、短尾与整片使用完全相同的采样时刻',async()=>{
  const {writeMovie}=await import('./export-media.mjs');
  for(const fps of [24,25,30,48,50,60,96,100,120,24000/1001,30000/1001,60000/1001]){
    const duration=7.5,times=exportSamples(duration,{fps});
    let ticks=0;
    for(let i=0;i<times.length;i++){
      const options={fps,frameRange:[i,i+1]};
      const clock=movieClock(duration,options);
      assert.deepEqual(exportSamples(duration,options),[times[i]]);
      assert.equal(clock.start,times[i]);
      assert.equal(clock.count,1);
      assert.equal(clock.offset,ticks);
      ticks+=clock.ticks;
    }
    assert.equal(ticks,movieClock(duration,{fps}).ticks);
    const got=[],frameRange=[17,times.length],clock=movieClock(duration,{fps,frameRange});
    const frame={width:64,height:48,pixels:time=>{got.push(time);return {toBlob:cb=>cb(true)};}};
    await writeMovie(frame,clock,1,a=>a,false,()=>{});
    assert.deepEqual(got,times.slice(17));
  }
});

test('截取帧号 · 越界、非整数、混用秒数和额外尾帧均拒绝',()=>{
  for(const frameRange of [[0],[0,11],[0,0],[3,2],[-1,1],[.2,5],[1,2,3],['0',1],null])
    assert.throws(()=>exportSamples(1,{fps:10,frameRange}),/frameRange/);
  for(const bad of [{fps:0},{start:0},{end:1},{includeEnd:true},{time:0},{pose:{}}])
    assert.throws(()=>exportSamples(1,{frameRange:[0,1],...bad}),/frameRange/);
  assert.throws(()=>movieClock(4e12,{fps:1,frameRange:[3e12,3e12+1]}),/时钟/);
  const dt=1+Number.EPSILON;
  assert.deepEqual(exportSamples(dt,{fps:2,frameRange:[2,3]}),[1]);
  assert.throws(()=>movieClock(dt,{fps:2,frameRange:[2,3]}),/时钟/);
});
