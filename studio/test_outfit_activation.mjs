import test from 'node:test';
import assert from 'node:assert/strict';
import {documentSession} from './model.mjs';
import {bindSlots,checkOutfits} from './modeling-outfits.mjs';
import {outfitActivation,outfitPreview} from './outfit-activation.mjs';
import {loadModel,createInstance} from './web-runtime.mjs';
import {cape} from './example-cape.mjs';
import {hairTest} from './example-pendulum.mjs';

function badge(m){
  for(const id of ['pinOn','pinOff'])m.source.svg.push(['g',{id}]);
  (m.rig.slots??=[]).push({id:'badge',active:'off',choices:{on:'pinOn',off:'pinOff'}});
  const pin={id:'pin',choices:{badge:'on'},exclusive:'brooch'};
  (m.rig.outfits??=[]).push(pin,{id:'plain',choices:{badge:null},exclusive:'brooch'});
  return pin;
}

test('S05 · 多层依赖只穿一次，预检和失败都不改已穿项，原始隐藏优先',()=>{
  const m=cape(),pin=badge(m),{rig}=m;
  pin.requires=['crimson'];pin.bones=['cloth2'];
  rig.outfits.push({id:'set',requires:['crimson','pin'],choices:{mantle:{long:'short'}}});
  const s=documentSession(m),actor=createInstance(loadModel(m));
  const plan=actor.previewWear(['set']);
  assert.deepEqual(plan.stack,['crimson','pin','set']);
  assert.deepEqual(plan.required,['crimson','pin']);
  assert.deepEqual(plan.sharedBones,{cloth2:['crimson','pin']});
  assert.deepEqual(plan.overlappingSlots,{mantle:['crimson','set']});
  assert.deepEqual(plan.activePendulums,['wind']);
  assert.deepEqual(actor.previewWear().stack,['crimson']);
  const ids=['set'];actor.wear(ids);ids.pop();
  assert.deepEqual(actor.previewWear(),plan);
  actor.wear(['crimson','pin','set']);assert.deepEqual(actor.previewWear().required,[]);
  const snapshot=actor.observe();
  assert.equal(snapshot.modeling.slots.mantle,'short');
  assert.equal(snapshot.modeling.slots.badge,'on');
  for(const ids of [undefined,null,'set',['pin','pin'],['absent'],['set','plain']])
    assert.throws(()=>actor.wear(ids),/套装|依赖/);
  assert.deepEqual(actor.observe(),snapshot);
  assert.throws(()=>actor.previewWear(['plain','set']),/互斥/);
  s.dispatch({op:'outfit.use',ids:['set']});
  const bind=bindSlots(rig);
  assert.equal(bind({},{badge:null}).slots.badge,null);
  s.dispatch({op:'undo'});assert.deepEqual(rig.outfitStack,['crimson']);
  assert.throws(()=>s.dispatch({op:'outfit.remove',id:'pin'}),/requires/);
  assert.throws(()=>s.dispatch({op:'outfit.set',value:{...pin,requires:['set']}}),/循环/);
  assert.throws(()=>s.dispatch({op:'outfit.set',value:{...pin,requires:['plain']}}),/互斥/);
  assert.throws(()=>s.dispatch({op:'outfit.set',value:{...pin,requires:'crimson'}}),/requires/);
  checkOutfits(rig);
  actor.dispose();
});

test('S05 · 共用网格、非零权重和父骨由替换项保留，不误激活已遮盖选项',()=>{
  const rig={
    slots:[{id:'trim',active:'base',choices:{base:'empty',linked:'edging',patch:'patch'}}],
    outfits:[{id:'owner',choices:{},bones:['root','mid','tip','unused']},
      {id:'silk',choices:{trim:'linked'}},{id:'lace',choices:{trim:{linked:'patch'}}}],
    bones:[{id:'root'},{id:'mid',parent:'root'},{id:'tip',parent:'mid'},{id:'unused'}],
    meshLinks:[{source:'main',target:'edging'}],
    skins:[{id:'main',target:'body',vertexWeights:[{tip:1,unused:0},{mid:1}]},{id:'pin',target:'patch',weights:{root:1}}]};
  checkOutfits(rig);
  assert.deepEqual([...outfitActivation(rig).bones],[]);
  assert.deepEqual(outfitPreview(rig,['silk']).activeBones.sort(),['mid','root','tip']);
  assert.deepEqual(outfitPreview(rig,['silk','lace']).activeBones,['root']);
  assert.deepEqual(outfitPreview(rig,['owner']).activeBones,['root','mid','tip','unused']);
});

for(const [name,example] of [['单轴摆链和三段骨物理',cape],['二维摆链',hairTest]]){
  test('S05 · 连续穿脱徽章时'+name+'与未换装实例逐帧一致',()=>{
    const m=example(),pin=badge(m),isCape=example===cape,base=isCape?['crimson']:[];
    pin.requires=base;
    documentSession(m);
    const model=loadModel(m),events=[[],[]];
    const [a,b]=events.map(arr=>createInstance(model,{onEvent:e=>arr.push(e)}));
    if(isCape)for(const actor of [a,b])actor.play(1,'slash',{mask:['arm','torso']});
    let maxMotion=0;
    for(let i=0;i<600;i++){
      if(i%11===3)a.wear(['pin']);
      if(i%11===9)a.wear(base);
      const p=a.update(1/73),q=b.update(1/73);
      assert.deepEqual(p.pose,q.pose,'摆链 '+i);
      assert.deepEqual(p.modeling.bonePhysics,q.modeling.bonePhysics,'骨物理 '+i);
      assert.deepEqual(p.modeling.bones,q.modeling.bones,'骨姿态 '+i);
      maxMotion=Math.max(maxMotion,Math.abs(p.pose[isCape?'cloth3':'hair3']));
    }
    assert.ok(maxMotion>.01);assert.deepEqual(events[0],events[1]);
    if(isCape){
      assert.equal(events[0].filter(e=>e.name==='hit').length,1);
      assert.deepEqual(a.wear([]).modeling.bonePhysics,{});
      assert.deepEqual(a.wear(['pin']).modeling.bonePhysics['drag-cloth3'].offset,[0,0]);
    }
    a.dispose();b.dispose();assert.throws(()=>a.previewWear(),/释放/);
  });
}

test('同槽叠穿可按基础附件覆盖，仍允许后层显式接续，原始空槽不被唤醒',()=>{
  const rig={slots:[{id:'trim',active:'tip',choices:{tip:'front',first:'silk',second:'lace',last:'pin'}}],
    outfits:[{id:'a',choices:{trim:{tip:'first'}}},{id:'b',choices:{trim:{tip:'second'}}},
      {id:'c',choices:{trim:{second:'last'}}}],outfitStack:['a','b','c']};
  const select=base=>bindSlots(rig)({},{trim:base}).slotDetails.trim;
  assert.equal(select('tip').choice,'first');
  rig.outfits[1].matchBase=true;checkOutfits(rig);
  assert.deepEqual(select('tip'),{base:'tip',choice:'last',outfit:'c'});
  assert.deepEqual(select(null),{base:null,choice:null,outfit:null});
  rig.outfitStack=['b','a'];assert.equal(select('tip').choice,'second');
  rig.outfits[0].matchBase=true;assert.equal(select('tip').choice,'first');
  rig.outfits[0].matchBase=1;assert.throws(()=>checkOutfits(rig),/基础选项/);
});
