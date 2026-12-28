import assert from 'node:assert/strict';
import test from 'node:test';
import {curvedRibbon} from './ai-ribbon.fixture.mjs';
import {refineBakeInPlace} from './ai-dynamics-refine.mjs';
import {documentSession} from './model.mjs';
import {planEdits} from './ai-edit.mjs';
import {planDynamics} from './ai-dynamics.mjs';
import {evaluateFrames} from './capture-timeline.mjs';
import {boneDeviation} from './pose-bake.mjs';

const bones=['r1','r2','r3'];
function curvedRail(){
  const {model:m,request}=curvedRibbon();
  delete request.dynamics.bake;
  const s=documentSession(m);
  s.dispatch(planEdits(s,request).command);
  return s;
}

function samplePeak(source,dest,times){
  const grid=times.map(time=>({time}));
  const [a,b]=[source,dest].map(m=>evaluateFrames(m,grid,{bones}));
  let peak=0;
  for(const {skeleton} of a){
    const result=b.next().value.skeleton;
    for(const id of bones)peak=Math.max(peak,boneDeviation(skeleton.world.get(id),result.world.get(id),36));
  }
  return peak;
}

for(const space of ['local','world'])for(const fps of [30,23]){
  test('AI 导向 · 三次 SVG 轨道的切向跳变跨 480 Hz 网格，复核 '+space+' '+fps+' fps',()=>{
    const s=curvedRail(),commands=[];
    const range=fps===23?{from:.2,to:1.3}:{};
    const config={bones,bake:{id:'sway',space,fps,tolerance:.1,layer:true,...range}};
    const {bake}=planDynamics(s.model,config,c=>commands.push(c));
    const dest=s.preview({op:'batch',commands}).model;
    const times=Array.from({length:2401},(_,i)=>i/1600);
    times.push(.7552083333333333);
    const peak=samplePeak(s.model,dest,times.sort((a,b)=>a-b));
    assert.ok(peak<=.1,'独立时钟最大误差 '+peak);
    assert.ok(bake.maxError<=.1);
    if(space==='local'){
      assert.ok(bake.refinement.initialError>.38);
      assert.ok(bake.refinement.cuts>0&&bake.refinement.added<=4096);
    }else assert.equal(bake.refinement,undefined);
    assert.equal(dest.rig.constraints[0].id,'follow');
  });
}

test('AI 导向 · 补采数量超过硬上限时停止，保留原采样序列',()=>{
  const {model}=curvedRail(),options={bones,space:'local',tolerance:.1};
  const frames=Array.from({length:4098},(_,i)=>({time:i/4097}));
  const initial=structuredClone(frames);
  const result=refineBakeInPlace(model,options,frames,frames.slice(1).map((_,i)=>i));
  assert.deepEqual(result,{limited:true,added:0,cuts:0});
  assert.deepEqual(frames,initial);
});
