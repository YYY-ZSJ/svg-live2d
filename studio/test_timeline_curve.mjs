import test from 'node:test';
import assert from 'node:assert/strict';
import {modelingFixture} from './test_modeling_fixture.mjs';
import {documentSession} from './model.mjs';
import {propertySampler} from './property-tracks.mjs';
import {materialSampler,materialTrack} from './material-model.mjs';
import {sampleAuthoredMotion} from './motion-runtime.mjs';
import {spineKeys,neighbor32} from './interop-spine-tracks.mjs';

const overshoot=[.25,1.5,.75,1.5];
test('A04 · 两键腕部过冲和七通道限幅，颜色不会跳到下一段',()=>{
  const m=modelingFixture(),s=documentSession(m);
  const keys=[{at:0,alpha:.1,curve:overshoot},{at:1,alpha:1,multiply:[2,4,0],add:[1,-1,.4]},{at:2,alpha:.25}];
  s.dispatch({op:'batch',commands:[
    {op:'motion-key',name:'smile',time:0,value:0,curve:overshoot},
    {op:'material-set',owner:'master',id:'shine',value:{target:'gold',keys}},
    {op:'property-set',id:'wrist',value:{kind:'bone',target:'lower',channel:'angle',keys:[[0,0,overshoot],[1,40]]}}
  ]});
  const at=t=>materialSampler(m)({},{animation:true,time:t}).get('gold');
  const coeff=at(.5);
  assert.ok(coeff[0]>2.2&&coeff[0]<2.3);
  assert.deepEqual(coeff.slice(1,5),[4,0,1,-1]);
  assert.ok(Math.abs(coeff[5]-.5)<1e-8);
  assert.equal(coeff[6],1);
  assert.equal(at(1.5)[6],.625);
  assert.ok(Math.abs(propertySampler(m)(.5).bones.lower.angle-50)<1e-7);
  assert.equal(propertySampler(m)(1).bones.lower.angle,40);
  assert.equal(sampleAuthoredMotion(m,.75).smile,1);
  assert.throws(()=>s.dispatch({op:'material-key',owner:'master',id:'shine',at:0,value:{curve:[-.1,1,1,1]}}),/插值/);
  assert.deepEqual(materialTrack(keys)(.5),coeff);
  s.dispatch({op:'undo'});assert.equal(at(.5),undefined);
});

test('A02 · 时间镜像严格保持离散边界和反向材质，撤销与重开',()=>{
  const m=modelingFixture(),s=documentSession(m);
  const flash=[{at:0,alpha:.1,curve:'step'},{at:1,alpha:1,curve:overshoot},{at:3,alpha:.2}];
  const slots=[[0,'navy'],[1,'ochre','step'],[2,null],[3,'navy']];
  const order=[[0,null],[1,['red','teal']],[3,null]];
  s.dispatch({op:'batch',commands:[
    {op:'material-set',owner:'master',id:'shine',value:{target:'gold',keys:flash}},
    {op:'property-set',id:'accessory',value:{kind:'slot',channel:'attachment',target:'wardrobe',keys:slots}},
    {op:'property-set',id:'depth',value:{kind:'order',channel:'sequence',target:'depth',keys:order}}
  ]});
  const sample=model=>{
    const p=propertySampler(model),at=materialTrack(model.animation.materials[0].keys);
    return t=>[p(t).slots.wardrobe,p(t).orders.depth,at(t)[6]];
  };
  const before=structuredClone(m.animation),expected=sample(structuredClone(m));
  s.dispatch({op:'motion-range',from:0,to:3,end:3,reverse:true});
  const restored=documentSession(JSON.parse(JSON.stringify(m))),actual=sample(restored.model);
  for(let i=0;i<=360;i++){
    const t=i/120,a=actual(t),b=expected(3-t);
    assert.deepEqual(a.slice(0,2),b.slice(0,2));
    assert.ok(Math.abs(a[2]-b[2])<1e-7);
  }
  restored.dispatch({op:'undo'});assert.deepEqual(restored.model.animation,before);
});

test('X02 · 反向保持以浮点时钟上一个可区分的瞬间切换，不重叠',()=>{
  const tick=neighbor32(.5,1);
  const out=spineKeys([[0,1,'inverseStep'],[.5,2,'inverseStep'],[tick,3,'inverseStep'],[1,4]],1,0);
  assert.deepEqual(out.map(r=>r.time),[0,neighbor32(0,1),.5,tick,neighbor32(tick,1),1]);
  assert.deepEqual(out.map(r=>r.value),[1,2,2,3,4,4]);
  assert.ok(out.slice(0,-1).every(k=>k.curve==='stepped'));
});
