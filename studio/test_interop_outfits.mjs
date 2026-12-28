import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareImport,exportFormat} from './interop.mjs';
import {documentSession} from './model.mjs';
import {loadModel,createInstance} from './web-runtime.mjs';
import {outfitPreview} from './outfit-activation.mjs';
import {linkedFixture} from './test_interop_mesh_fixture.mjs';

const fmt='spine-4.2';
function gear(){
  const f=linkedFixture(),{data}=f;
  const parent=data.bones[0].name;
  data.bones.push({name:'clasp',parent,skin:true},{name:'fringe',parent:'clasp',skin:true},
    {name:'seal',parent,skin:true},{name:'ribbon',parent,skin:true});
  data.skins[1].bones=['seal','clasp'];
  data.skins[2].bones=['seal','fringe'];
  data.skins.push({name:'cord',bones:['ribbon'],attachments:{}});
  return f;
}
function apply({model,data,options}){
  const plan=prepareImport(model,fmt,data,options);
  const session=documentSession(model);
  session.dispatch(plan.command);
  return {...plan,session};
}

test('共享专属骨、隐式父骨、纯骨皮肤和同名衣装在独立运行时按穿戴组合启停',()=>{
  const f=gear(),{model,data}=f;
  const {report}=apply(f);
  assert.deepEqual(report.losses,[]);
  const actor=createInstance(loadModel(JSON.parse(JSON.stringify(model))));
  const [a,b,c]=model.rig.outfits.map(o=>o.id);
  const base=data.bones.filter(b=>!b.skin).map(b=>b.name);
  for(const [worn,expected,extra] of [[[],null,[]],[[a],a,['seal','clasp']],
    [[a,b],b,['seal','clasp','fringe']],[[b,a],a,['seal','clasp','fringe']],
    [[b],b,['fringe','clasp','seal']],[[c],null,['ribbon']],[[],null,[]]]){
    const result=actor.wear(worn);
    assert.equal(result.modeling.slotDetails.sleeve.outfit,expected);
    assert.deepEqual(actor.previewWear().activeBones.sort(),[...base,...extra].sort());
  }
  actor.dispose();
  const back=exportFormat(model,fmt);
  assert.deepEqual(back.data.skins.map(s=>s.bones),data.skins.map(s=>s.bones));
  assert.deepEqual(back.data.bones.filter(b=>b.skin).map(b=>b.name),data.bones.filter(b=>b.skin).map(b=>b.name));
});

test('编辑归属直接导回，撤销恢复，缺少的专属骨和未选择的皮肤报告名称',()=>{
  const f=gear(),{model}=f,{session}=apply(f),[first]=model.rig.outfits;
  session.dispatch({op:'outfit.set',value:{...first,bones:['clasp','ribbon']}});
  assert.deepEqual(exportFormat(model,fmt).data.skins[1].bones,['clasp','ribbon']);
  session.dispatch({op:'undo'});
  assert.deepEqual(exportFormat(model,fmt).data.skins[1].bones,['seal','clasp']);
  const partial=gear();
  delete partial.options.skinAttachments.special;
  partial.data.skins[2].bones.push('unknown');
  const {report}=apply(partial);
  assert.ok(report.losses.some(s=>s.includes('unknown')));
  assert.ok(report.losses.some(s=>s.includes('未选用皮肤 special')));
  assert.ok(!outfitPreview(partial.model.rig).activeBones.includes('clasp'));
  assert.ok(outfitPreview(partial.model.rig,[partial.model.rig.outfits[0].id]).activeBones.includes('clasp'));
});

test('穿戴约束和穿戴受控骨可以分属两件衣装，单穿约束不会唤醒无主骨',()=>{
  const f=gear(),{model,data}=f;
  data.transform=[{name:'follow',bones:['ribbon'],target:data.bones[0].name,skin:true}];
  data.skins[1].transform=['follow'];
  const {session}=apply(f);
  const [a,,c]=model.rig.outfits.map(o=>o.id);
  const rule=model.rig.constraints.find(r=>r.id==='SpineFollow.follow');
  assert.equal(rule.requireActiveBones,true);
  const one=outfitPreview(model.rig,[a]);
  assert.ok(!one.activeBones.includes('ribbon'));
  assert.ok(!one.activeConstraints.includes(rule.id));
  assert.ok(outfitPreview(model.rig,[c,a]).activeConstraints.includes(rule.id));
  const back=exportFormat(model,fmt).data;
  assert.deepEqual(back.skins[1].bones,data.skins[1].bones);
  assert.deepEqual(back.skins[1].transform,['follow']);
  session.dispatch({op:'constraint.set',value:{...rule,requireActiveBones:false}});
  assert.ok(outfitPreview(model.rig,[a]).activeBones.includes('ribbon'));
  assert.throws(()=>session.dispatch({op:'constraint.set',value:{...rule,requireActiveBones:1}}),/依赖开关/);
});
