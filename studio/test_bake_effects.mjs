import assert from 'node:assert/strict';
import test from 'node:test';
import {bakeGrid} from './bake-grid.mjs';
import {captureTimeline} from './capture-timeline.mjs';
import {recordedClip} from './motion-bake.mjs';
import {sampleAuthoredMotion} from './motion-runtime.mjs';
import {clipPhase} from './motion-layers.mjs';
import {sampleTrack} from './value-curve.mjs';

function facialLayer(rate){
  const channels={blink:{mode:'override',id:'ParamEyeLOpen',gain:-1,origin:1,effect:'EyeBlink',
    partner:{mode:'override',id:'ParamEyeROpen',gain:-1,origin:1,keys:[[0,0,'step'],[.375,.8,'inverseStep'],[.5,0]]}}};
  const effects={EyeBlink:[[0,1,'step'],[.125,0,'inverseStep'],[.25,1]]};
  const mix={channels,effects,fadeIn:0,fadeOut:0,loop:false};
  const clip={id:'clip',duration:1,tracks:{blink:[[0,0]]},mix};
  const layer={clip:'clip',start:0,end:2,fadeIn:0,fadeOut:0,weight:1,mode:'override',loop:true,enabled:true,offset:rate<0?1:0,rate};
  return {rig:{parameters:{blink:{min:0,max:1,default:0}}},pose:{blink:0},
    animation:{duration:2,tracks:{},clips:[clip],layers:[layer]}};
}

test('A08 · 独立模型眨眼与另一只眼的单点值在正反循环中都要留住',()=>{
  for(const rate of [1,-1]){
    const model=facialLayer(rate),options={from:0,to:2,fps:1,channels:['blink'],protectChanges:true};
    const frames=captureTimeline(model,options);
    const baked=recordedClip(model,{id:'take',...options,frames,tolerance:.001});
    for(const [key,height] of [[.125,1],[.375,.4]])for(const cycle of [0,1]){
      const t=cycle+(rate>0?key:1-key);
      for(const dt of [-1e-7,0,1e-7]){
        const expected=dt===0?height:0;
        assert.equal(sampleAuthoredMotion(model,t+dt).blink,expected);
        assert.equal(sampleTrack(baked.tracks.blink,t+dt),expected);
      }
    }
  }
});

test('A08 · 采样上限覆盖普通、受保护和额外的阶跃两侧时刻',()=>{
  const model=facialLayer(1),base={from:0,to:2,fps:2};
  const collect=extra=>Array.from(bakeGrid(model,{...base,...extra}));
  assert.throws(()=>collect({maxSamples:4}),/缩短/);
  assert.equal(collect({maxSamples:5}).length,5);
  const all=collect({protectChanges:true});
  assert.equal(collect({protectChanges:true,maxSamples:all.length}).length,all.length);
  assert.throws(()=>collect({protectChanges:true,maxSamples:all.length-1}),/缩短/);
});

test('循环层保留正余数的精确时刻，极小负余数依入口和末端约定',()=>{
  const clip={duration:4};
  const forward={start:0,end:16,rate:1,offset:0,loop:true};
  const reverse={...forward,rate:-1};
  for(const t of [Number.MIN_VALUE,.6252,4.6252,8.6252,12.6252]){
    const value=t%4;
    assert.equal(clipPhase(forward,clip,t),value);
    if(t>.1)assert.equal(clipPhase(reverse,clip,t),4-value);
  }
  for(const t of [4,8,12]){
    assert.equal(clipPhase(forward,clip,t),0);
    assert.equal(clipPhase(reverse,clip,t),4);
  }
  assert.equal(clipPhase(forward,clip,16),4);
  assert.equal(clipPhase(reverse,clip,16),0);
  assert.equal(clipPhase(reverse,clip,Number.MIN_VALUE),4);
  assert.equal(clipPhase({...reverse,end:Number.MIN_VALUE},clip,Number.MIN_VALUE),0);
  assert.equal(clipPhase({...reverse,offset:4},clip,0),4);
});
