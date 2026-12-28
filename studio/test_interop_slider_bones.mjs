import assert from 'node:assert/strict';
import test from 'node:test';
import {existsSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {dial,dialSpec,loopedDial,openDial} from './test_interop_slider_fixture.mjs';
import {evaluateFrames} from './capture-timeline.mjs';
import {sliderOrder} from './animation-slider.mjs';
import {sampleMotion} from './motion-runtime.mjs';
import {boneDeviation} from './pose-bake.mjs';
import {exportFormat} from './interop.mjs';
import {neighbor32} from './interop-spine-tracks.mjs';
import {exportMixedSpine} from './interop-asset-spine-bake.mjs';
import {assetCommand} from './interop-asset.mjs';
import {grip} from './example-grip.mjs';

const run=(m,b={})=>exportMixedSpine(m,{animation:'take',bake:{...dialSpec.bake,...b}});
const raw=m=>exportFormat(m,'spine-4.2',{animation:'take'}).data;

function compare(source,data,targets){
  const back=openDial(data).model,times=new Set();
  for(const id of targets)for(const keys of Object.values(data.animations.take.bones[id]))
    for(const {time} of keys)for(const d of [-1,0,1]){
      const t=neighbor32(time,d);
      if(t>=0&&t<=source.animation.duration)times.add(t);
    }
  const grid=[...times].sort((a,b)=>a-b).map(time=>({time}));
  const [original,round]=[source,back].map(m=>evaluateFrames(m,grid,{bones:targets}));
  for(const {time,skeleton} of original){
    const {world}=round.next().value.skeleton;
    for(const {id,length} of source.rig.bones)if(targets.includes(id))
      assert.ok(boneDeviation(skeleton.world.get(id),world.get(id),length)<.01,id+' @ '+time);
  }
}

test('Spine 滑块 · 逆序声明按依赖取样，叠加反放层，只记录主轴与有效层事件',()=>{
  const {model:m}=dial(),before=structuredClone(m),direct=raw(m);
  assert.deepEqual(sliderOrder(m).map(r=>r.s.id),['turn','pull','hold']);
  assert.throws(()=>run(m,{snapSteps:false}),e=>e.at==='asset.options.bake.snapSteps'&&e.message.includes('hand'));
  const {data,report}=run(m),stats=report.bake,{take}=data.animations;
  assert.equal(stats.boneSliders,3);
  assert.ok(stats.boneSliderKeys>=4&&stats.boneSliderProbes<20000);
  assert.equal(stats.boneSnapped,2);
  assert.ok(stats.boneRawError>20&&stats.boneMaxError<.01&&stats.boneMaxShift<1e-7);
  assert.ok(report.losses.some(s=>s.includes('交互控制')&&s.includes('滑块')));
  assert.ok(report.losses.some(s=>s.includes('hold')&&s.includes('不触发')));
  assert.deepEqual(take.events.map(e=>e.name),['tick','tick','cue','tick','tick','tick']);
  for(const id of ['grip','echo'])assert.deepEqual(data.animations[id],direct.animations[id]);
  for(const id of ['wrist','tag'])assert.deepEqual(take.bones[id],direct.animations.take.bones[id]);
  assert.deepEqual(m,before);
  compare(m,data,['wrist','hand','tag']);
});

test('Spine 滑块 · 反向循环层也控制上游，越过滑块两端、单刻折返和停驻不提前',()=>{
  const {model:m}=loopedDial(),{data,report}=run(m);
  assert.ok(report.bake.boneSnapped>=10&&report.bake.boneMaxError<.01);
  assert.deepEqual(data.animations.take.bones.tag,raw(m).animations.take.bones.tag);
  compare(m,data,['wrist','hand']);
  const endpoint=dial().model;
  Object.assign(endpoint.rig.sliders[0],{loop:true,range:[.2,.6]});
  compare(endpoint,run(endpoint).data,['hand']);
  const held=dial().model;
  held.animation.clips.find(c=>c.id==='gain').tracks.flex=[[0,0,'linear'],[.35,.72,'linear'],[.65,.72,'linear'],[1,1]];
  compare(held,run(held).data,['hand']);
});

test('Spine 滑块 · 共享锚点时保留同刻事件，单精度内错序或丢峰拒写',()=>{
  const event=time=>{
    const {model,session}=dial();
    session.dispatch({op:'motion-event',id:'delay',name:'delay',time});
    return model;
  };
  const at=.7600000000000001,{data}=run(event(at)),{take}=data.animations;
  const tick=take.events.find(e=>e.name==='delay').time;
  const row=take.bones.hand.rotate,i=row.findIndex(k=>k.time===tick);
  assert.ok(i>0&&Math.abs(row[i].value-row[i-1].value)>39);
  assert.throws(()=>run(event(.76000004)),e=>e.message.includes('delay')&&e.message.includes('先后'));
  const {model}=dial(),target=model.animation.clips.find(c=>c.id==='grip').propertyTracks[0];
  target.keys=[[0,0],[.3,0],[.3000001,76],[.3000002,0],[1,0]];
  assert.throws(()=>run(model),e=>e.hint.includes('合并')&&e.message.includes('hand'));
  target.keys=[[0,0,'step'],[.5,75,'inverseStep'],[1,0]];
  assert.throws(()=>run(model),/共用单精度/);
});

test('Spine 滑块 · 保留手腕限角与蓄力姿态，换刃、袖口、材质和片段事件分别说明',()=>{
  const m=grip(),bones=['wrist','power'],{data,report}=run(m,{bones,events:false});
  assert.equal(report.bake.boneSliders,1);
  assert.equal(report.bake.boneSnapped,0);
  assert.ok(report.bake.boneMaxError<.01);
  for(const text of ['slot weapon','deform sleeve','材质 ember','不触发'])
    assert.ok(report.losses.some(s=>s.includes('charge-up')&&s.includes(text)));
  compare(m,data,bones);
});

test('Spine 滑块 · 源工程仍可改控制区间，重开副本可改骨键、撤销和再次交接',()=>{
  const {model:m,session:s}=dial(),before=structuredClone(m),first=run(m);
  s.dispatch({op:'slider.set',value:{...m.rig.sliders[2],range:[-80,80]}});
  assert.notEqual(sampleMotion(m,.53).flex,sampleMotion(before,.53).flex);
  const {data}=run(m);
  assert.notDeepEqual(data.animations.take.bones.hand,first.data.animations.take.bones.hand);
  compare(m,data,['hand']);
  s.dispatch({op:'undo'});
  for(const field of ['source','rig','animation','pose'])assert.deepEqual(s.model[field],before[field]);
  const {model,session}=openDial(data),name='Spine.hand.angle',i=5;
  const [time,old]=model.animation.tracks[name][i],clips=structuredClone(model.animation.clips);
  session.dispatch({op:'motion-key',name,time,value:old+2});
  const copy=openDial(exportFormat(model,'spine-4.2').data).model;
  assert.equal(copy.animation.tracks[name][i][1],old+2);
  session.dispatch({op:'undo'});
  assert.equal(session.model.animation.tracks[name][i][1],old);
  session.dispatch({op:'redo'});
  assert.equal(session.model.animation.tracks[name][i][1],old+2);
  assert.deepEqual(session.model.animation.clips,clips);
});

test('Spine 滑块 · 周期参数和反查超限给定位，严格模式不写近似文件',async t=>{
  const {model}=dial();
  model.rig.parameters.flex.repeat=true;
  assert.throws(()=>run(model),e=>e.message.includes('hold')&&e.hint.includes('展开'));
  delete model.rig.parameters.flex.repeat;
  Object.assign(model.rig.sliders[0],{loop:true,range:[.2,.20000000001]});
  assert.throws(()=>run(model),e=>e.message.includes('hold')&&e.hint.includes('扩大'));
  const dir=mkdtempSync(join(tmpdir(),'slider-'));
  t.after(()=>rmSync(dir,{force:true,recursive:true}));
  const scene=join(dir,'scene.json'),file=join(dir,'take.spine.json'),strict=JSON.stringify({...dialSpec,requireClean:true});
  writeFileSync(scene,JSON.stringify(dial().model));
  const preview=await assetCommand(['plan-export',scene,'spine',strict]);
  assert.equal(preview.ready,false);
  assert.equal(preview.bake.boneSliders,3);
  await assert.rejects(()=>assetCommand(['export',scene,'spine',file,strict]),e=>e.at==='asset.options.requireClean');
  assert.equal(existsSync(file),false);
});
