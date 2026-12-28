import test from 'node:test';
import assert from 'node:assert/strict';
import {findItems,projectBrief,sampleItems} from './ai-query.mjs';
import {documentSession} from './model.mjs';
import {grip} from './example-grip.mjs';
import {loopedDial} from './test_interop_slider_fixture.mjs';

test('按控制骨或片段查滑块，单项可安全修改并交回 slider.set',()=>{
  const model=grip(),session=documentSession(model);
  assert.equal(projectBrief(model).counts.sliders,1);
  const [value]=findItems(model,{kind:'sliders',q:'wrist'}).items;
  assert.deepEqual(value,model.rig.sliders[0]);
  assert.deepEqual(findItems(model,{kind:'sliders',q:'power-up'}).items,[value]);
  assert.equal(findItems(model,{q:'charge-up'}).items[0].kind,'sliders');
  value.range[1]=80;
  assert.equal(model.rig.sliders[0].range[1],28);
  session.dispatch({op:'slider.set',value});
  assert.deepEqual(model.rig.sliders,[value]);
  assert.deepEqual(sampleItems(model,{times:[0,1.6],params:['charge'],sliders:['charge-up']}).rows,
    [[0,0,[-24,0,0,1]],[1.6,.5,[28,.5,.5,1]]]);
});

test('查动作用控制片段实际取到的局部时刻，尊重二级传参、反向窗口和跨界',()=>{
  const {model}=loopedDial();
  const times=[.1174,.1173,.1174],sliders=['hold','turn','pull'];
  const before=structuredClone(model);
  const first=findItems(model,{kind:'sliders',limit:1});
  assert.equal(first.total,3);
  assert.equal(first.next,1);
  const second=findItems(model,{kind:'sliders',cursor:first.next,detail:'table'});
  assert.deepEqual(second.rows.map(r=>r[0]),['pull','turn']);
  const result=sampleItems(model,{times,sliders,bones:['hand'],params:['flex'],digits:6});
  assert.deepEqual(result.columns,['seconds','flex','world.hand','slider.hold','slider.turn','slider.pull']);
  assert.deepEqual(result.sliderFields,['value','local','fraction','weight']);
  assert.deepEqual(result.sliderClips,{hold:'grip',turn:'phase',pull:'gain'});
  assert.deepEqual(result.rows[0][3],[.08805,.279875,.720125,.8]);
  assert.deepEqual(result.rows[1][3],[.087975,.280063,.719937,.8]);
  assert.deepEqual(result.rows[0],result.rows[2]);
  assert.notDeepEqual(result.rows[0][2],result.rows[1][2]);
  assert.deepEqual(model,before);
});

test('只查手动滑块也可用，缺省不扩写，混合通道合计仍限 16 条',()=>{
  const model=grip(),times=[0];
  const value={id:'charge-up',clip:'power-up',range:[0,4],value:1,window:[1,0],mix:0};
  documentSession(model).dispatch({op:'slider.set',value});
  assert.deepEqual(sampleItems(model,{times,sliders:[value.id]}).rows,[[0,[1,.75,.25,0]]]);
  assert.ok(!('sliderFields' in sampleItems(model,{times,params:['charge']})));
  assert.throws(()=>sampleItems(model,{times,sliders:['missing']}),/滑块不存在 missing/);
  assert.throws(()=>sampleItems(model,{times,sliders:'charge-up'}),/数组/);
  assert.throws(()=>sampleItems(model,{times,params:['charge'],sliders:Array(15).fill(value.id),bones:['wrist']}),/16/);
});
