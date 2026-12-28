import test from 'node:test';
import assert from 'node:assert/strict';
import {documentSession,sample} from './model.mjs';
import {modelingFixture} from './test_modeling_fixture.mjs';
import {createInstance,loadModel} from './web-runtime.mjs';
import {blendWeights} from './blend-forms.mjs';

test('L02 · 眨眼优先，微笑按余量混合，闭唇压制不影响视线',()=>{
  const group=[{form:'blink',parameter:'blink',priority:2},{form:'smile',parameter:'smile',suppress:['closed']}];
  const pose={blink:.6,smile:1,closed:0,gaze:.4};
  assert.deepEqual(blendWeights(group,pose,1),[.6,.4]);
  assert.deepEqual(blendWeights(group,{...pose,closed:1},1),[.6,0]);
  assert.deepEqual(blendWeights(group,{...pose,blink:1},1),[1,0]);
  assert.equal(pose.gaze,.4);
});

test('L07 · 同音量多口形烘焙，改一处不污染源序列',()=>{
  const m=modelingFixture(),s=documentSession(m),channels={open:'open',wide:'wide',round:'round',closed:'closed'};
  for(const id of Object.keys(channels))s.dispatch({op:'param.set',id,value:{min:0,max:1}});
  const cues=['A','I','U','M','sil'].map((shape,i)=>({time:i*.2,shape}));
  s.dispatch({op:'viseme-bake',id:'voice',channels,cues,duration:1});
  s.dispatch({op:'motion-layer',id:'speak',clip:'voice',end:1});
  assert.equal(sample(m,0).open,1);assert.equal(sample(m,.2).wide,1);assert.equal(sample(m,.4).round,1);
  assert.equal(sample(m,.6).open,0);assert.equal(sample(m,.8).round,0);
  s.dispatch({op:'motion-key',clip:'voice',name:'round',time:.4,value:.7});
  assert.equal(sample(m,.4).round,.7);assert.equal(sample(m,.2).wide,1);
  assert.throws(()=>s.dispatch({op:'viseme-bake',id:'bad',channels,cues:[{time:0,shape:'?'}],duration:1}));
});

test('L06 · 三段输出、停顿滞后、倒序求值，实时重置',()=>{
  const m=modelingFixture(),s=documentSession(m);
  const segments=['root','middle','tip'].map(output=>({output,frequency:3,damping:.75}));
  for(const {output} of segments)s.dispatch({op:'param.set',id:output,value:{min:-80,max:80}});
  s.dispatch({op:'track',name:'turn',keys:[[0,0,'linear'],[.2,40],[.8,40],[1,0]]});
  s.dispatch({op:'pendulum.set',value:{id:'hair',input:'turn',segments}});
  const p=sample(m,.2);assert.ok(p.turn>p.root&&p.root>p.middle&&p.middle>p.tip&&p.tip>0);
  sample(m,1);assert.deepEqual(sample(m,.2),p);
  assert.throws(()=>s.dispatch({op:'pendulum.set',value:{id:'bad',input:'tip',segments}}));
  const a=createInstance(loadModel(m));a.input('head',{turn:40});a.update(.2);a.resetPhysics();
  assert.equal(a.observe().pose.tip,40);
});

test('S05/R06 · 组合套装停用独占骨和约束，共享父骨与卸装后的挂点',()=>{
  const m=modelingFixture();
  m.rig.outfits=[{id:'cape',choices:{wardrobe:'ochre'},bones:['lower','upper'],constraints:['joint-limit']},
    {id:'weapon',choices:{wardrobe:'navy'},bones:['upper']}];
  m.rig.attachments=[{id:'tip',kind:'point',bone:'lower',point:[49,0]},
    {id:'face',kind:'bounds',bone:'upper',points:[[0,0],[8,0],[8,8],[0,8]]}];
  const s=documentSession(m),a=createInstance(loadModel(m));
  a.wear(['cape']);assert.ok(a.attachment('tip'));assert.ok(a.attachment('face'));
  a.update(.3);a.wear(['weapon']);assert.equal(a.attachment('tip'),null);
  assert.equal(a.elapsed,.3);assert.ok(a.attachment('face'));
  a.wear([]);assert.equal(a.attachment('face'),null);
  assert.throws(()=>s.dispatch({op:'outfit.set',value:{...m.rig.outfits[0],bones:['missing']}}));
});
