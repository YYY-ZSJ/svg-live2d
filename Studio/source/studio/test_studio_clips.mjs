import test from 'node:test';
import assert from 'node:assert/strict';
import {documentSession} from './model.mjs';
import {clipScene,clipOrder} from './test_clip_scene.mjs';
import {loadModel,createInstance} from './web-runtime.mjs';
import {at} from './geometry.mjs';

test('S07 · 先引用后定义，静止 SVG 多骨边界与随骨裁剪使用同一组变形顶点',()=>{
  const m=clipScene();
  for(const inverse of [true,false]){
    m.rig.attachments[0].inverse=inverse;
    const actor=createInstance(loadModel(m)),opts={screen:false};
    assert.deepEqual(actor.attachment('arm').points,m.rig.attachments[1].points);
    assert.deepEqual(actor.attachment('slice').targets,['aura','arc']);
    for(let i=0;i<=240;i++){
      const state=actor.update(i?1/120:0).modeling,points=actor.attachment('arm').points;
      assert.deepEqual(actor.attachment('slice').points,points);
      const tip=at(state.bones.lower,[43,0]),edge=at(state.bones.lower,[43,-7+(state.properties.bounds.arm?.[2][1]??0)]);
      assert.ok(Math.hypot(edge[0]-points[2][0],edge[1]-points[2][1])<1e-6);
      for(const p of [[43,40],[0,0],[70,50],tip]){
        assert.equal(actor.clipTest('slice',p,opts),actor.hitTest(p,opts).includes('arm')!==inverse);
      }
    }
    actor.dispose();
  }
});

test('S07 · 错位、混用坐标、悬空边界与无效起止槽不进工程',()=>{
  const m=clipScene(),s=documentSession(m),clip=m.rig.attachments[0];
  for(const changes of [{resource:'cut'},{space:'root'},{bounds:'tip'},{bounds:'missing'},{startSlot:'arc',endSlot:'before'}])
    assert.throws(()=>s.dispatch({op:'attachment.set',value:{...clip,...changes}}));
  assert.throws(()=>s.dispatch({op:'attachment.remove',id:'arm'}));
  assert.throws(()=>s.dispatch({op:'attachment.set',value:{id:'slice',kind:'clip',target:'arc',space:'root',resource:'ratio'}}));
  s.dispatch({op:'attachment.set',value:{id:'slice',kind:'clip',target:'arc',inverse:true,resource:'cut'}});
  const actor=createInstance(loadModel(m));
  assert.equal(actor.clipTest('slice',[50,50]),null);
  actor.dispose();
});

test('S07 · 插槽按绘序越过裁剪门，旧固定次序保持独立，查询可指定受影响图层',()=>{
  const m=clipOrder(),s=documentSession(m),opts={screen:false},a=createInstance(loadModel(m));
  for(const [i,targets] of [['gate','center','right'],['gate','right','left'],['gate','left'],['gate','center','right']].entries()){
    const frame=a.update(i ? .5 : 0).modeling;
    assert.deepEqual(frame.attachments.mask.targets,targets);
    for(const id of ['left','center','right']){
      assert.equal(a.clipTest('mask',[5,75],{...opts,target:id}),!targets.includes(id));
      assert.equal(a.clipTest('mask',[5,20],{...opts,target:id}),true);
    }
  }
  const value=m.rig.attachments[1];
  assert.throws(()=>s.dispatch({op:'attachment.set',value:{...value,order:'bad'}}),/绘序/);
  s.dispatch({op:'attachment.set',value:{...value,throughEnd:false,endSlot:'center'}});
  const b=createInstance(loadModel(m));
  assert.deepEqual(b.update(0).modeling.attachments.mask.targets,['gate','center']);
  a.dispose();b.dispose();
});
