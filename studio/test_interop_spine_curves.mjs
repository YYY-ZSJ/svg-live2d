import test from 'node:test';
import assert from 'node:assert/strict';
import {exportFormat} from './interop.mjs';
import {exportMixedSpine} from './interop-asset-spine-bake.mjs';
import {queryAsset} from './interop-asset-query.mjs';
import {curveScene,curveFixture} from './test_interop_curve_fixture.mjs';

const format='spine-4.2',json=v=>JSON.parse(JSON.stringify(v));
const write=(model,options)=>exportFormat(model,format,options);
const clips=data=>queryAsset('turn.spine.json',{format,data},['clips']).rows;
const base=data=>data.animations.swipe.bones.base;
const turn={op:'motion-key',name:'Spine.base.angle',time:.2425,value:-12};

test('骨曲线 · 主轴和未激活片段恢复原柄，双轴独立，重开再导保持不变',()=>{
  const raw=curveFixture(),{model}=curveScene(),before=structuredClone(model);
  const {data,report}=write(json(model));
  assert.deepEqual(json(write(model).data),json(data));
  assert.deepEqual(model,before);
  assert.deepEqual(report.losses,[]);
  assert.equal(report.boneCurves,9);
  assert.equal(report.lateStarts,2);
  assert.equal(base(data).translatex[0].time,.125);
  assert.equal(report.curveEdits,undefined);
  assert.deepEqual(clips(raw).map(r=>r.boneCurves),[8,1]);
  assert.deepEqual(clips(data).map(r=>[r.boneKeys,r.boneCurves]),[[15,8],[2,1]]);
  assert.deepEqual(base(data).rotate,base(raw).rotate);
  assert.deepEqual(json(data.animations['shelf/return']),raw.animations['shelf/return']);
  for(const type of ['scale','translate','shear']){
    const controls=base(raw)[type][0].curve;
    assert.deepEqual(base(data)[type+'x'].at(-2).curve,controls.slice(0,4));
    assert.deepEqual(base(data)[type+'y'].at(-2).curve,controls.slice(4));
  }
  const again=write(curveScene(data).model);
  assert.deepEqual(json(again.data.animations),json(data.animations));
  assert.equal(again.report.boneCurves,9);
});

test('骨曲线 · 只动首段中点，后段原柄保留，改名重开、另存和撤销重做都可复验',()=>{
  const {model,session}=curveScene(),before=write(model);
  session.dispatch(turn);
  const changed=write(model),{data,report}=changed;
  assert.equal(report.boneCurves,8);
  assert.equal(report.curveEdits,1);
  assert.equal(report.firstCurveEdit,'swipe / base / rotate');
  assert.deepEqual(report.losses,[]);
  const keys=base(data).rotate;
  assert.equal(keys.length,12);
  assert.equal(keys[5].value,12);
  assert.deepEqual(keys.slice(-2),base(before.data).rotate.slice(-2));
  assert.deepEqual(data.animations['shelf/return'],before.data.animations['shelf/return']);
  assert.deepEqual(json(write(curveScene(data).model).data.animations),json(data.animations));
  const split=write(model,{animation:'work'});
  assert.equal(split.report.boneCurves,16);
  assert.deepEqual(base(split.data),base(before.data));
  assert.deepEqual(split.data.animations.work,data.animations.swipe);
  session.dispatch({op:'undo'});
  assert.deepEqual(write(model),before);
  session.dispatch({op:'redo'});
  assert.deepEqual(write(model),changed);
  session.dispatch({op:'param.rename',map:{'Spine.base.angle':'turn'}});
  assert.deepEqual(json(write(json(model)).data),json(data));
});

test('骨曲线 · 共用端点变动使左右段各自回退，单轴比例和插值可分别改',()=>{
  const {model,session}=curveScene();
  session.dispatch({...turn,time:.5,value:-8});
  let result=write(model);
  assert.equal(result.report.curveEdits,2);
  assert.equal(base(result.data).rotate[10].value,8);
  session.dispatch({op:'undo'});
  session.dispatch({op:'property-key',id:'Spine.base.scaleX',time:.575,value:1.37});
  result=write(model);
  assert.equal(result.report.curveEdits,1);
  assert.equal(base(result.data).scalex[5].value,1);
  assert.equal(base(result.data).scaley.length,2);
  session.dispatch({...turn,value:-10.25,curve:'step'});
  result=write(model);
  assert.equal(result.report.curveEdits,2);
  assert.equal(base(result.data).rotate[5].curve,'stepped');
});

test('骨曲线 · 旧工程缺少控制信息时逐键原样导出，坏记录不会顶替可编辑绘制值',()=>{
  const {model}=curveScene(),meta=model.interop[format];
  const rows=meta.boneCurves['SpineClip.swipe'];
  const angle=rows.find(r=>r.axis==='rotate');
  angle.spans[0][2]=-100;
  const bad=write(model);
  assert.equal(bad.report.curveEdits,1);
  assert.equal(base(bad.data).rotate[5].value,10.25);
  delete meta.boneCurves;
  const {data,report}=write(model);
  assert.equal(report.boneCurves,undefined);
  assert.deepEqual(clips(data).map(r=>[r.boneKeys,r.boneCurves]),[[89,undefined],[11,undefined]]);
  assert.deepEqual(base(data).rotate.slice(0,10),base(bad.data).rotate.slice(0,10));
});

test('延迟起轨 · 只移除导入时自动加的中性键，原有和改过的零时阶跃照常写出',()=>{
  const raw=curveFixture(),axes=base(raw);
  axes.rotate=[{time:0,value:0,curve:'stepped'},{time:.25,value:10}];
  axes.translate=[{time:.125,x:2,y:-9},{time:.875,x:30,y:4}];
  const {model,session}=curveScene(raw);
  const current=()=>base(write(model).data);
  assert.deepEqual(current().rotate,axes.rotate);
  assert.equal(current().translatex[0].time,.125);
  assert.equal(current().translatey[0].time,.125);
  session.dispatch({op:'motion-key',name:'Spine.base.x',time:0,value:1,curve:'step'});
  assert.deepEqual(current().translatex[0],{time:0,value:1,curve:'stepped'});
  assert.equal(current().translatey[0].time,.125);
  session.dispatch({op:'undo'});
  session.dispatch({op:'motion-key',name:'Spine.base.x',time:0,value:0,curve:'linear'});
  assert.deepEqual(current().translatex[0],{time:0,value:0});
  session.dispatch({op:'undo'});
  session.dispatch({op:'motion-key',name:'Spine.base.x',time:.0625,value:1});
  assert.equal(current().translatex[0].curve,'stepped');
  assert.equal(current().translatex[1].time,.0625);
  session.dispatch({op:'undo'});
  session.dispatch({op:'motion-key-remove',name:'Spine.base.x',time:.125});
  session.dispatch({op:'motion-key',name:'Spine.base.x',time:.25,value:3});
  assert.deepEqual(current().translatex[0],{time:0,value:0,curve:'stepped'});
  assert.equal(current().translatex[1].time,.25);
});

test('骨曲线 · 显式烘焙的骨使用合入后的轴，原片段按原控制点另存',()=>{
  const {model}=curveScene(),before=structuredClone(model),direct=write(model);
  const {data,report}=exportMixedSpine(model,{animation:'take',bake:{bones:['base','tip'],fps:30,boneTolerance:.02}});
  assert.equal(report.boneCurves,9);
  assert.equal(report.lateStarts,2);
  assert.deepEqual(data.animations.swipe,direct.data.animations.swipe);
  assert.deepEqual(data.animations['shelf/return'],direct.data.animations['shelf/return']);
  assert.equal(report.bake.boneMuted,1);
  assert.ok(report.bake.boneMaxError<.02);
  assert.ok(data.animations.take.bones.base.rotate.length>base(data).rotate.length);
  assert.deepEqual(model,before);
});
