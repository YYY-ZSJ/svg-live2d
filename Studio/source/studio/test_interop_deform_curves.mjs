import test from 'node:test';
import assert from 'node:assert/strict';
import {documentSession} from './model.mjs';
import {prepareEdit} from './ai-task.mjs';
import {prepareImport,exportFormat} from './interop.mjs';
import {queryAsset} from './interop-asset-query.mjs';
import {subdivide} from './interop-reader-refine.mjs';
import {exportMixedSpine} from './interop-asset-spine-bake.mjs';
import {cuffFixture,cuffScene,reweight,retouch} from './test_interop_deform_curve_fixture.mjs';

const format='spine-4.2',json=v=>JSON.parse(JSON.stringify(v));
const write=(m,options)=>json(exportFormat(m,format,options));
const list=data=>queryAsset('cuff.spine.json',{format,data},['clips']).rows;
const frames=(data,name='swing',skin='default')=>data.animations[name].attachments[skin].sleeve.band.deform;
const reopen=m=>documentSession(json(m));
const blue=m=>m.animation.propertyTracks[0];

test('共享网格、独立变形和备用片段保留连续曲线、奇数偏移、延迟起轨及最后阶跃',()=>{
  const {model,data,report}=cuffScene(),prior=json(model),out=write(model);
  assert.deepEqual(report.losses,[]);
  assert.equal(blue(model).keys.length,22);
  assert.equal(out.report.deformCurves,8);
  assert.equal(out.report.deformCurveEdits,undefined);
  for(const a of [data,out.data]){
    assert.deepEqual(list(a).map(r=>[r.deformKeys,r.deformCurves]),[[7,4],[undefined,undefined],[7,4]]);
  }
  for(const label of ['swing','ripple'])
    assert.deepEqual(out.data.animations[label].attachments,data.animations[label].attachments);
  assert.deepEqual(out.data.skins,data.skins);
  assert.deepEqual(json(model),prior);
  const again=write(cuffScene(json(out.data)).model);
  assert.equal(again.report.deformCurves,8);
  assert.deepEqual(again.data,out.data);
  const named=write(model,{animation:'take'});
  assert.equal(named.report.deformCurves,12);
  assert.deepEqual(named.data.animations.take,out.data.animations.swing);
});

test('重涂共享权重后只改备用金饰一个逐骨偏移，其余七条曲线保留，重开撤销重做',()=>{
  const {model,session}=cuffScene();
  session.dispatch(reweight);
  const weighted=write(model);
  assert.equal(weighted.report.deformCurves,8);
  assert.equal(weighted.data.skins[0].attachments.sleeve.band.vertices[18],.765);
  const saved=json(model),plan=prepareEdit(session,retouch);
  assert.deepEqual(json(model),saved);
  session.dispatch(plan.command);
  const again=reopen(model),out=write(again.model);
  assert.equal(out.report.deformCurves,7);
  assert.equal(out.report.deformCurveEdits,1);
  assert.equal(out.report.firstDeformEdit,'ripple / special / sleeve / band @ 0.25 s');
  assert.deepEqual(out.data.animations.swing,weighted.data.animations.swing);
  assert.deepEqual(frames(out.data,'ripple'),frames(weighted.data,'ripple'));
  const gold=a=>frames(a,'ripple','special');
  assert.equal(gold(out.data).length,12);
  assert.deepEqual(gold(out.data)[0],gold(weighted.data)[0]);
  assert.deepEqual(gold(out.data).find(k=>k.time===.625),{time:.625,offset:4,vertices:[1.5,.5,2,-4]});
  const round=write(cuffScene(json(out.data)).model);
  assert.equal(round.report.deformCurves,7);
  // Reimport decomposes offsets using the new weights. Compare the reader's
  // precision only for those offsets, and every other field exactly.
  function packed(data){
    const copy=json(data);
    for(const key of gold(copy))if(key.vertices)key.vertices=key.vertices.map(Math.fround);
    return copy;
  }
  assert.deepEqual(packed(round.data),packed(out.data));
  again.dispatch({op:'undo'});
  assert.deepEqual(write(again.model).data,weighted.data);
  again.dispatch({op:'redo'});
  assert.deepEqual(write(again.model).data,out.data);
  again.dispatch({op:'undo'});
  again.dispatch({op:'undo'});
  assert.equal(write(again.model).data.skins[0].attachments.sleeve.band.vertices[18],.5);
});

test('原画镜像、非等比缩放和剪切下，逐骨位移经材料空间往返仍与原曲线相符',()=>{
  const {model,data,options}=cuffFixture();
  model.source.svg.find(n=>n[1]?.id==='blue')[1].transform='translate(50 50) rotate(23.5) skewX(7) scale(-2 1.75)';
  const plan=prepareImport(model,format,data,options);
  assert.deepEqual(plan.report.losses,[]);
  documentSession(model).dispatch(plan.command);
  const out=write(reopen(model).model);
  assert.equal(out.report.deformCurves,8);
  for(const skin of ['default','special']){
    const restored=frames(out.data,'swing',skin);
    for(const key of restored)if(key.vertices)key.vertices=key.vertices.map(Math.fround);
    assert.deepEqual(restored,frames(data,'swing',skin));
  }
});

test('重涂后切边、拆面并保形重拓扑，新增骨影响仍可逐段复原',()=>{
  const {model,session}=cuffScene();
  session.dispatch(reweight);
  const count=model.rig.skins[0].mesh.vertices.length;
  subdivide(model,true);
  const refined=model.rig.skins[0].mesh.vertices.length;
  assert.ok(refined>count);
  const {report,data}=write(reopen(model).model);
  assert.equal(data.skins[0].attachments.sleeve.band.uvs.length,refined*2);
  assert.equal(report.deformCurves,8);
  assert.equal(report.deformCurveEdits,undefined);
  assert.equal(write(cuffScene(data).model).report.deformCurves,8);
});

test('解除共享后给继承轨恢复原控制，独立轨仍用自己的曲线，编辑一处不影响主件',()=>{
  const {model,session}=cuffScene();
  const original=write(model);
  for(const {id} of [...model.rig.meshLinks])session.dispatch({op:'meshLink.detach',id});
  const detached=write(reopen(model).model);
  assert.equal(detached.report.links,0);
  assert.equal(detached.report.deformCurves,12);
  for(const name of ['swing','ripple']){
    assert.deepEqual(frames(detached.data,name,'jade'),frames(original.data,name));
    assert.deepEqual(frames(detached.data,name,'special'),frames(original.data,name,'special'));
  }
  const offsets={id:'jade',clip:'SpineClip.ripple',bone:'arm',set:[[.25,2,2,1]]};
  session.dispatch(prepareEdit(session,{weights:{offsets}}).command);
  const revised=write(model);
  assert.equal(revised.report.deformCurves,11);
  assert.equal(revised.report.firstDeformEdit,'ripple / jade / sleeve / band @ 0.125 s');
  assert.deepEqual(frames(revised.data,'ripple'),frames(original.data,'ripple'));
  for(let i=0;i<3;i++)session.dispatch({op:'undo'});
  assert.deepEqual(write(model),original);
});

function adjust(change){
  const {model,session}=cuffScene();
  const track=blue(model),[time,v,ease]=track.keys[change.index??5];
  const value=structuredClone(v);
  change.edit?.(value);
  session.dispatch({op:'property-key',id:track.id,time:change.at??time,value,curve:change.curve??ease});
  return write(reopen(model).model);
}

test('共用端点改动同时影响前后两段，插入手修键、改缓动和改微量骨偏移均不丢失',()=>{
  const both=adjust({index:10,edit:v=>{v[2][0]+=1;}});
  assert.equal(both.report.deformCurveEdits,2);
  assert.equal(frames(both.data).length,22);
  assert.deepEqual(frames(both.data)[10].vertices,[2,-2,6,-3]);
  const split=adjust({at:.28125});
  assert.equal(split.report.deformCurveEdits,1);
  assert.ok(frames(split.data).some(k=>k.time===.28125));
  assert.deepEqual(frames(split.data).at(-3).curve,[.5,-.15,.75,1.08]);
  const step=adjust({curve:'step'});
  assert.equal(step.report.deformCurveEdits,1);
  assert.equal(frames(step.data)[5].curve,'stepped');
  const tiny=adjust({edit:v=>{v[2][2].arm[0]+=1e-9;}});
  assert.equal(tiny.report.deformCurveEdits,1);
  assert.ok(frames(tiny.data)[5].vertices[1]>2);
  const outside=adjust({edit:v=>{v[0][1]+=2;}});
  assert.equal(outside.report.deformCurveEdits,1);
  assert.equal(frames(outside.data)[5].offset,1);
  assert.equal(frames(outside.data)[5].vertices[0],-4);
});

test('改动内部采样时刻或取消单精度时钟后仍遵循当前工程',()=>{
  const {model}=cuffScene();
  const track=blue(model),saved=track.keys[5][0];
  track.keys[5][0]+=.001;
  const out=write(reopen(model).model);
  assert.equal(out.report.deformCurveEdits,1);
  assert.equal(frames(out.data)[5].time,saved+.001);
  track.keys[5][0]=saved;
  delete track.timePrecision;
  const plain=write(reopen(model).model);
  assert.equal(plain.report.deformCurveEdits,2);
  assert.equal(frames(plain.data).length,22);
});

test('旧档缺少控制信息继续逐键导出，错误的控制时间、值域或形状不能盖掉修形',()=>{
  const {model}=cuffScene(),meta=model.interop[format],source=meta.deformCurves;
  delete meta.deformCurves;
  const flat=write(model);
  assert.equal(flat.report.deformCurves,undefined);
  assert.equal(frames(flat.data).length,22);
  for(const bad of [[1,8],[2,-1],[3,.99],[7,0],null]){
    meta.deformCurves=json(source);
    const controls=meta.deformCurves['SpineClip.swing'][blue(model).id];
    if(bad)controls[0][bad[0]]=bad[1];
    else controls[0]=null;
    const out=write(model);
    assert.equal(out.report.deformCurves,7);
    assert.equal(out.report.deformCurveEdits,1);
    assert.deepEqual(frames(out.data).slice(0,10),frames(flat.data).slice(0,10));
  }
});

test('显式合入主轴时不把烘焙的结果误认成旧曲线，未选修形和原动作保留',()=>{
  const {model}=cuffScene();
  const source=json(model);
  const {data,report}=exportMixedSpine(model,{animation:'mix',bake:{deforms:['blue'],tolerance:.0003}});
  assert.equal(report.deformCurves,10);
  assert.equal(frames(data,'mix').length,report.bake.keys);
  assert.ok(!frames(data,'mix').some(k=>Array.isArray(k.curve)));
  assert.deepEqual(frames(data,'mix','special'),frames(data,'swing','special'));
  assert.deepEqual(json(model),source);
});
