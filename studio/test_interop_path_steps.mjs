import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtempSync,writeFileSync,existsSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {belt} from './test_interop_arm_fixture.mjs';
import {evaluateFrames} from './capture-timeline.mjs';
import {exportMixedSpine} from './interop-asset-spine-bake.mjs';
import {assetCommand} from './interop-asset.mjs';
import {neighbor32} from './interop-spine-tracks.mjs';
import {exportFormat,prepareImport} from './interop.mjs';
import {blankProject} from './project-settings.mjs';
import {documentSession} from './model.mjs';
import {boneDeviation} from './pose-bake.mjs';

const bones=['a','b','c'],cuts=[.7450025081634521,.7956663966178894];
const spec={animation:'take',bake:{bones,snapSteps:true}};
const run=(model,options={})=>exportMixedSpine(model,{...spec,bake:{...spec.bake,...options}});

function reopen(data){
  const m=blankProject('back',320,216);
  const {command}=prepareImport(m,'spine-4.2',data,{animation:'take',origin:[160,108]});
  documentSession(m).dispatch(command);
  return m;
}

test('Spine 导向 · 只在明确允许时合入两处真实跳变，邻近单精度帧和未选骨仍保持原姿态',()=>{
  const m=belt(true),before=structuredClone(m),prior=exportFormat(m,'spine-4.2',{animation:'take'}).data;
  assert.throws(()=>run(m,{snapSteps:false}),e=>e.hint.includes('snapSteps')&&e.message.includes('世界骨轴误差'));
  const {data,report}=run(m),stats=report.bake,{take,slide}=data.animations;
  assert.equal(stats.bonePathCuts,2);
  assert.ok(stats.bonePathProbes>0&&stats.bonePathProbes<=4096);
  assert.equal(stats.boneSnapped,2);
  assert.equal(stats.boneRawTarget,'c');
  assert.ok(stats.boneRawError>63&&stats.boneMaxError<.01&&stats.boneMaxShift<3e-8);
  assert.ok(report.losses.some(l=>l.includes('原时钟')));
  assert.ok(report.losses.some(l=>cuts.every(t=>l.includes(t+' 秒'))));
  assert.deepEqual(slide,prior.animations.slide);
  for(const id of ['left','right'])assert.deepEqual(take.bones[id],prior.animations.take.bones[id]);
  assert.deepEqual(m,before);
  const times=cuts.flatMap(t=>Array.from({length:65},(_,i)=>({time:neighbor32(t,i-32)})));
  const compare=other=>{
    const replay=evaluateFrames(other,times,{bones});
    for(const {skeleton} of evaluateFrames(m,times,{bones})){
      const copy=replay.next().value.skeleton;
      for(const {id,length} of m.rig.bones)assert.ok(boneDeviation(skeleton.world.get(id),copy.world.get(id),length)<.01);
    }
  };
  const saved=reopen(data);
  compare(saved);
  const session=documentSession(saved),name='Spine.a.angle',out=()=>exportFormat(session.model,'spine-4.2').data;
  compare(reopen(out()));
  const clips=structuredClone(saved.animation.clips),i=Math.floor(saved.animation.tracks[name].length/4);
  const [time,old]=saved.animation.tracks[name][i];
  session.dispatch({op:'motion-key',name,time,value:old+5});
  const changed=reopen(out());
  assert.equal(changed.animation.tracks[name][i][1],old+5);
  compare(changed);
  session.dispatch({op:'undo'});
  assert.equal(session.model.animation.tracks[name][i][1],old);
  session.dispatch({op:'redo'});
  assert.equal(session.model.animation.tracks[name][i][1],old+5);
  assert.deepEqual(session.model.animation.clips,clips);
});

test('Spine 导向 · 跳变前一可表示刻与同刻事件可交接，区间内不同事件必须拒绝',()=>{
  const add=(m,time,id='hit')=>documentSession(m).dispatch({op:'motion-event',id,name:id,time});
  const model=belt(true),at=.7956663724921098,previous=neighbor32(cuts[1],-1);
  add(model,previous,'before');
  add(model,at,'on');
  const {data}=run(model,{events:true});
  assert.deepEqual(data.animations.take.events.map(k=>[k.time,k.name]),[[previous,'before'],[cuts[1],'on']]);
  for(const time of [.795666345,.79566638,cuts[1]]){
    const m=belt(true);add(m,time);
    assert.throws(()=>run(m,{events:true}),e=>e.at==='asset.options.bake.bones'&&e.message.includes('hit'));
  }
});

test('Spine 导向 · 普通变速不加停顿，邻近作者峰值仍然按原时刻判错',()=>{
  const m=belt(),ordinary=run(m,{snapSteps:false}),aligned=run(m);
  assert.equal(aligned.report.bake.bonePathCuts,undefined);
  assert.deepEqual(aligned.data,ordinary.data);
  const weighted=belt(true);
  const value={kind:'bone',target:'a',channel:'x',keys:[[0,0],[.3,0],[.3000001,78],[.3000002,0],[1,0]]};
  documentSession(weighted).dispatch({op:'property-set',id:'narrow',value});
  assert.throws(()=>run(weighted),e=>e.hint.includes('合并')&&e.message.includes('0.3000001'));
});

test('Spine 导向 · 预演显示原始偏差和实际校验，严格模式不写出近似动作',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'rail-'));
  t.after(()=>rmSync(dir,{force:true,recursive:true}));
  const scene=join(dir,'scene.json'),file=join(dir,'take.spine.json'),strict=JSON.stringify({...spec,requireClean:true});
  writeFileSync(scene,JSON.stringify(belt(true)));
  const preview=await assetCommand(['plan-export',scene,'spine',strict]);
  assert.equal(preview.ready,false);
  assert.ok(preview.bake.boneRawError>63&&preview.bake.boneMaxError<.01);
  await assert.rejects(()=>assetCommand(['export',scene,'spine',file,strict]),e=>e.at==='asset.options.requireClean');
  assert.equal(existsSync(file),false);
});
