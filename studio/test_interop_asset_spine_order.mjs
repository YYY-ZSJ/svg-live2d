import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync,existsSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {orderScene,openSleeve,sampleOrder} from './test_interop_order_fixture.mjs';
import {exportMixedSpine} from './interop-asset-spine-bake.mjs';
import {exportFormat} from './interop.mjs';
import {neighbor32} from './interop-spine-tracks.mjs';
import {assetCommand} from './interop-asset.mjs';

const bake=(model,options={})=>exportMixedSpine(model,{animation:'take',bake:{orders:true,...options}});
const read=data=>openSleeve(JSON.parse(JSON.stringify(data)));
function compare(model,data){
  const before=sampleOrder(model),after=sampleOrder(read(data).model);
  const times=new Set(Array.from({length:481},(_,i)=>Math.fround(i/240)));
  for(const {time} of data.animations.take.drawOrder)if(time>0&&time<2)
    for(const t of [neighbor32(time,-1),time,neighbor32(time,1)])times.add(t);
  for(const t of times)assert.deepEqual(after(t),before(t),'主轴 '+t);
}

test('Spine 绘序 · 单用 orders 按有效权重切换，原片段、旧键和同刻事件保留，重开可编辑可撤销',()=>{
  const {model}=orderScene({deform:false}),old=structuredClone(model);
  const plain=exportFormat(model,'spine-4.2',{animation:'take'}).data.animations;
  const {data,report}=bake(model),{take,...clips}=data.animations;
  const {take:base,...sources}=plain;
  assert.deepEqual(clips,sources);
  assert.deepEqual(take,{...base,drawOrder:take.drawOrder});
  assert.deepEqual(take.drawOrder.map(k=>k.time),[0,.125,.25,.5,.75,1,1.25,1.5,1.75,2]);
  assert.deepEqual(take.drawOrder[3],{time:.5});
  assert.deepEqual(take.events.map(e=>[e.time,e.int]),[[.375,7],[.375,8]]);
  assert.equal(report.bake.orderSnapped,0);
  assert.equal(report.bake.orderKeys,10);
  assert.ok(report.losses.every(s=>s.includes('图集')));
  assert.deepEqual(model,old);
  compare(model,data);
  const {model:reopened,session}=read(data),prior=structuredClone(reopened);
  const id=reopened.animation.propertyTracks.find(r=>r.kind==='order').id;
  session.dispatch({op:'property-key',id,time:.25,value:null});
  assert.deepEqual(sampleOrder(reopened)(.25),sampleOrder(model)(0));
  const edited=exportFormat(reopened,'spine-4.2');
  assert.ok(edited.report.losses.some(s=>s.includes('同名片段绘序')));
  assert.equal(edited.data.animations.take.drawOrder[2].offsets,undefined);
  session.dispatch({op:'undo'});
  for(const key of ['source','rig','pose','animation','interop'])assert.deepEqual(reopened[key],prior[key]);
  session.dispatch({op:'redo'});
  assert.deepEqual(sampleOrder(reopened)(.25),sampleOrder(model)(0));
});

test('Spine 绘序 · 五槽加权网格、反向循环、淡变覆盖，仅合入 Deform 的误差可复现',()=>{
  const {model}=orderScene({reverse:true,shading:true});
  const options={deforms:true,tolerance:.0002};
  const old=exportMixedSpine(model,{animation:'take',bake:options});
  assert.ok(old.report.losses.some(s=>s.includes('层 sweep')&&s.includes('order')));
  const a=sampleOrder(model),b=sampleOrder(read(old.data).model);
  const diff=Array.from({length:481},(_,i)=>i/240).filter(t=>a(t).join()!==b(t).join());
  assert.deepEqual([diff.length,diff[0]],[331,.125]);
  assert.throws(()=>bake(model),e=>e.at==='asset.options.bake.snapSteps'&&e.hint.includes('snapSteps:true'));
  const {data,report}=bake(model,{...options,snapSteps:true});
  const {orderKeys,orderSnapped,orderMaxShift,orderSourceTime,orderSnappedTime,maxError}=report.bake;
  assert.equal(orderKeys,11);
  assert.equal(orderSnapped,7);
  assert.equal(orderMaxShift,orderSnappedTime-orderSourceTime);
  assert.ok(maxError<options.tolerance&&orderMaxShift<1.2e-7);
  assert.ok(report.losses.some(s=>s.includes('次绘序切换')));
  assert.ok(!report.losses.some(s=>s.includes('未合入主轴')));
  compare(model,data);
});

test('Spine 绘序 · 反放接缝三态、变速和正弦淡变按两侧可观察时刻逐一复核',()=>{
  const {model,session}=orderScene({reverse:true,deform:false});
  const frame=sampleOrder(model);
  assert.equal(new Set([neighbor32(1,-1),1,neighbor32(1,1)].map(t=>frame(t).join())).size,3);
  session.dispatch({op:'motion-layer',id:'sweep',rate:-1.75,fadeCurve:'sine',fadeIn:.125});
  assert.throws(()=>bake(model,{snapSteps:true}),/无法分离 0\.571428/);
  for(const rate of [-1,-2,1.6,2.5]){
    session.dispatch({op:'motion-layer',id:'sweep',rate,offset:rate>0?0:1});
    const {data}=bake(model,{snapSteps:true});
    compare(model,data);
  }
});

test('Spine 绘序 · 同一单精度时刻不可吞掉中间态或越过事件，显式选择不能丢失',()=>{
  const {model,session}=orderScene({deform:false});
  const id=model.rig.orders[0].id,list=model.rig.orders[0].targets;
  const direct=keys=>session.dispatch({op:'property-set',id,value:{kind:'order',target:id,channel:'sequence',keys}});
  session.dispatch({op:'motion-layer',id:'sweep',enabled:false});
  assert.throws(()=>bake(model),/主轴没有/);
  direct([[.500000001,[...list].reverse()],[.500000002,null]]);
  const snapped=()=>bake(model,{snapSteps:true});
  assert.throws(snapped,/无法分离/);
  direct([[.374999999,[...list].reverse()]]);
  assert.throws(snapped,e=>e.at==='asset.options.bake.orders'&&e.message.includes('事件 hit'));
  direct([[0,[list[0],list[1],list[3],list[2],...list.slice(4)]]]);
  assert.throws(snapped,e=>e.at==='asset.options.bake.orders'&&e.message.includes('分隔'));
  direct([[0,null,'inverseStep'],[.5,[...list].reverse()],[.75,null]]);
  compare(model,snapped().data);
  model.rig.sliders=[{id:'slide',clip:'SpineClip.sweep',range:[0,1],value:.25}];
  assert.throws(snapped,/滑块 slide/);
});

test('Spine 绘序 · 文件预演拒写、有损拦截与低成本回读',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'spine-order-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const path=join(dir,'model.json'),out=join(dir,'take.spine.json');
  const {model}=orderScene({deform:false,reverse:true});
  const original=JSON.stringify(model);
  writeFileSync(path,original);
  const preview=(bake,strict=false)=>assetCommand(['plan-export',path,'spine',JSON.stringify({animation:'take',bake,requireClean:strict})]);
  for(const options of [{orders:true},{orders:'yes'},{orders:true,fps:12},{orders:true,tolerance:.001}]){
    const error=await preview(options);
    assert.equal(error.ready,false);assert.ok(error.at.startsWith('asset.options.bake.'));
  }
  const settings={orders:true,snapSteps:true};
  const blocked=await preview(settings,true);
  assert.equal(blocked.ready,false);
  const save=requireClean=>assetCommand(['export',path,'spine',out,JSON.stringify({animation:'take',bake:settings,requireClean})]);
  await assert.rejects(()=>save(true),e=>e.at==='asset.options.requireClean');
  assert.equal(existsSync(out),false);
  const ready=await preview(settings),saved=await save(false);
  assert.ok(ready.ready);assert.equal(ready.bytes,saved.bytes);
  assert.equal(saved.verified,'spine-4.2');
  const [take]=(await assetCommand([out,'clips','take'])).rows;
  assert.equal(take.orderKeys,ready.bake.orderKeys);assert.ok(take.deformKeys>0);
  assert.equal((await assetCommand([path,'clips','sweep'])).rows[0].orderKeys,5);
  assert.equal(readFileSync(path,'utf8'),original);
});
