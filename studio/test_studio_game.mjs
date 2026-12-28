import test from 'node:test';
import assert from 'node:assert/strict';
import {scout} from './example-scout.mjs';
import {documentSession} from './model.mjs';
import {modelingFixture} from './test_modeling_fixture.mjs';
import {createInstance,loadModel} from './web-runtime.mjs';
import {bindSliders} from './animation-slider.mjs';
import {materialSampler} from './material-model.mjs';

test('S04 · 同步采样肌肉、掌心、插槽，跳过事件，拒绝循环写入',()=>{
  const m=modelingFixture(),s=documentSession(m);
  const clip='wrist',offsets=y=>m.rig.skins[0].mesh.vertices.map(()=>[0,y]);
  s.dispatch({op:'motion-clip',id:clip,duration:1,events:[{id:'hit',time:.5,name:'hit'}]});
  s.dispatch({op:'property-set',clip,id:'muscle',value:{kind:'deform',target:'woven',channel:'offsets',keys:[[0,offsets(0)],[1,offsets(6)]]}});
  s.dispatch({op:'property-set',clip,id:'grip',value:{kind:'slot',target:'wardrobe',channel:'attachment',keys:[[0,'navy'],[.5,'ochre']]}});
  s.dispatch({op:'material-set',clip,owner:'clip',id:'tint',value:{target:'palm',keys:[{at:0,alpha:1},{at:1,alpha:.5}]}});
  s.dispatch({op:'slider.set',value:{id:'muscles',bone:'upper',channel:'angle',range:[0,40],clip}});
  const events=[],a=createInstance(loadModel(m),{onEvent:e=>events.push(e)});
  a.input('wrist',{turn:20});
  const r=a.update(.6);
  assert.equal(r.modeling.slots.wardrobe,'ochre');
  assert.equal(r.modeling.properties.deforms.woven[0][1],3);
  const ctx=bindSliders(m)(r.pose,{animation:true,time:.6});
  assert.equal(ctx.live[0].local,.5);assert.ok(materialSampler(m)(r.pose,ctx).has('palm'));
  assert.deepEqual(events,[]);
  assert.throws(()=>s.dispatch({op:'property-set',clip,id:'conflict',value:{kind:'bone',target:'upper',channel:'angle',keys:[[0,0]]}}),/循环/);
});

test('S05/S06/R03 · 跑步换披风，三骨惯性与武器独立，打断后腿继续',()=>{
  const model=loadModel(scout());
  for(const t of [.3,.32]){
    const events=[],a=createInstance(model,{onEvent:e=>events.push(e)}),b=createInstance(model);
    for(let i=0;i<6;i++){
      a.wear(['crimson']);a.update(.12);b.update(.12);
      assert.ok(a.observe().modeling.activeBones.includes('cloth3'));
      assert.notEqual(a.observe().pose.cloth3,0);
      a.wear([]);assert.equal(a.observe().pose.cloth3,0);
      assert.ok(!a.observe().modeling.activeBones.includes('cloth1'));assert.ok(a.attachment('blade'));
    }
    a.play(1,'slash',{mask:['arm','torso']});a.update(t);b.update(t);
    a.play(1,'hurt',{mix:.06});a.update(.2);b.update(.2);
    assert.deepEqual(a.observe().modeling.bones.front,b.observe().modeling.bones.front);
    assert.equal(events.filter(e=>e.name==='hit').length,t<.31?0:1);
    a.update(.4);b.update(.4);assert.deepEqual(a.observe().modeling.bones,b.observe().modeling.bones);
    a.dispose();b.dispose();
  }
});
