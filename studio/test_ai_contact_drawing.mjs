import {test} from 'node:test';
import assert from 'node:assert/strict';
import {documentSession} from './model.mjs';
import {modelingFixture} from './test_modeling_fixture.mjs';
import {queryContact} from './ai-contact.mjs';
import {prepareEdit} from './ai-task.mjs';
import {drawingTracks} from './ai-contact-drawing.mjs';

const pin={bone:'lower',point:[0,0],drawing:'cuffs',target:[6,3],from:.5,to:1,fps:20,maxError:.02};

test('绘片接触使用共同时间表核对二维误差，已占用的轨名与单轴均保全',()=>{
  const frames=[[0,0],[.08,.08],[0,0],[0,0]].map((anchor,i)=>({time:i*.25+.2,anchor}));
  const model={animation:{propertyTracks:[{id:'pin-2.targetX'}]}};
  const tracks=drawingTracks(model,'pin-2',frames,{axis:'xy',maxError:.1});
  assert.deepEqual(tracks.map(t=>t.id),['pin-2.targetX-2','pin-2.targetY']);
  assert.deepEqual(tracks.map(t=>t.value.keys.length),[3,3]);
  assert.equal(drawingTracks(model,'pin-2',frames,{axis:'x',maxError:.1}).length,0);
  assert.equal(drawingTracks(model,'pin-2',frames,{axis:'y',maxError:0})[0].value.channel,'targetY');
});

test('渲染取点只在需要时调用，测量缺失、重复坐标系与非法目标在写入前返回',()=>{
  const s=documentSession(modelingFixture()),before=structuredClone(s.model);
  for(const [partial,at] of [[{reference:'upper'},'reference'],[{drawing:''},'drawing'],[{target:'a'},'target'],
    [{space:'world'},'space'],[{drawing:undefined,space:'local'},'space'],[{},'drawing']]){
    assert.throws(()=>queryContact(s.model,{...pin,...partial}),{at:'contact.'+at});
  }
  assert.throws(()=>prepareEdit(s,{contact:pin},()=>new Map()),{at:'contact.drawing'});
  assert.deepEqual(s.model,before);
});