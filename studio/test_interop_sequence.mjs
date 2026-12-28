import {sequenceFixture,linkedSequence,importSequence} from './test_interop_sequence_fixture.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {documentSession,sample} from './model.mjs';
import {blankProject} from './project-settings.mjs';
import {prepareImport,exportFormat} from './interop.mjs';
import {bindSlots} from './modeling-outfits.mjs';
import {propertySampler} from './property-sampler.mjs';

const format='spine-4.2';
const names=['ink0','ink1','ink2'];
function source(){
  return {skeleton:{spine:'4.2.121'},bones:[{name:'base'}],slots:[{name:'pulse',bone:'base',attachment:'ink0'}],
    skins:[{name:'default',attachments:{pulse:Object.fromEntries(names.map(name=>[name,{width:20,height:20}]))}}]};
}
function into(data){
  const model=blankProject('帧序列',120,120);
  for(const id of names)model.source.svg.push(['rect',{id,width:'20',height:'20'}]);
  const session=documentSession(model),result=prepareImport(model,format,data,{});
  assert.deepEqual(result.report.losses,[]);
  session.dispatch(result.command);
  return session;
}
function sampler(model){
  const solve=bindSlots(model.rig),props=propertySampler(model);
  return t=>solve(sample(model,t),props(t).slots,t).slots.pulse;
}
function nativeSequence(mode,reverse){
  const session=into(source()),slot=session.model.rig.slots[0];
  const sequence={frames:names,fps:24,index:1,mode,reverse};
  session.dispatch({op:'slot.set',value:{...slot,sequence}});
  session.dispatch({op:'motion-settings',duration:1.375});
  return session;
}
test('X02 · 原生附件序列在空主轴导出，保留末帧时长、反向和起始索引',()=>{
  for(const mode of ['loop','once','pingpong'])for(const reverse of [false,true]){
    const {model}=nativeSequence(mode,reverse),actual=sampler(model);
    const out=exportFormat(model,format);
    assert.ok(!out.report.losses.some(s=>s.includes('序列')),out.report.losses.join(' '));
    const restored=into(out.data).model,back=sampler(restored);
    assert.equal(restored.animation.duration,model.animation.duration);
    for(let n=0;n<=165;n++)assert.equal(back(n/120),actual(n/120),mode+' t='+n/120);
  }
});
test('X02 · 序列键只到直接槽位接管之前，可隐藏和恢复，导回无重复时刻',()=>{
  const session=nativeSequence('pingpong',true),m=session.model;
  session.dispatch({op:'property-set',id:'override',value:{kind:'slot',target:'pulse',channel:'attachment',
    keys:[[.5,null,'step'],[.875,'ink2','step']]}});
  const {data}=exportFormat(m,format);
  const keys=data.animations.animation.slots.pulse.attachment;
  assert.equal(keys.filter(k=>k.time===.5).length,1);
  assert.equal(keys.find(k=>k.time===.5).name,null);
  const back=into(data).model,current=sampler(m),again=sampler(back);
  for(let i=0;i<=165;i++){
    const actual=again(i/120);
    assert.equal(actual===back.interop[format].empty[0].choice?null:actual,current(i/120));
  }
});

test('X02 · 序列附件展开为选项，保留原始设定、换槽、隐藏和共享变形',()=>{
  for(const isMesh of [true,false]){
    const input=sequenceFixture(isMesh),initial=structuredClone(input.data);
    const {model,session,report}=importSequence(input);
    assert.deepEqual(input.data,initial);
    assert.deepEqual(report.losses,[]);
    assert.equal(report.sequences.frames,4);
    assert.equal(model.rig.meshLinks?.length??0,isMesh?3:0);
    const {data}=exportFormat(model,format);
    const parts=data.skins[0].attachments.sleeve;
    assert.equal(parts.band.path,'spark03');
    assert.equal(parts.band04.path,'spark04');
    if(isMesh)assert.equal(parts.band04.parent,'band');
    const reloaded=importSequence({...sequenceFixture(isMesh),data});
    assert.deepEqual(reloaded.report.losses,[]);
    for(const m of [model,reloaded.model]){
      const clip=m.animation.clips.find(c=>c.label==='loop');
      const {choices}=m.rig.slots[0],doc={...m,animation:clip},bind=bindSlots(m.rig);
      const at=t=>choices[bind(sample(doc,t),{},t).slots.sleeve];
      assert.equal(at(0),'spark03');assert.equal(at(.25),'spark04');
      assert.equal(at(.375),'other');assert.equal(at(.625),'spark03');
      assert.equal(at(1.125),'spark03');assert.equal(at(1.5),'spark05');
    }
    session.dispatch({op:'undo'});
    assert.equal(model.rig.slots?.length??0,0);
  }
});
test('X02 · 序列缺帧与异常播放间隔有具体诊断，不写入部分换帧键',()=>{
  const f=sequenceFixture();
  delete f.options.attachments.sleeve.band04;
  const result=prepareImport(f.model,format,f.data,f.options);
  assert.ok(result.report.losses.some(s=>s.includes('spark04')));
  const g=sequenceFixture();
  g.data.animations.loop.attachments.default.sleeve.band.sequence[0].delay=1e-20;
  const bad=prepareImport(g.model,format,g.data,g.options);
  assert.ok(bad.report.losses.some(s=>s.includes('loop')&&s.includes('换帧')));
  assert.equal(g.model.revision,0);
});

test('X02 · 已有独立动画的链接序列逐帧保留自己的 Deform',()=>{
  const {model,report}=importSequence(linkedSequence());
  assert.deepEqual(report.losses,[]);
  assert.equal(report.links,4);
  const out=exportFormat(model,format);
  for(const animation of Object.values(out.data.animations)){
    const parts=animation.attachments.default.sleeve;
    assert.deepEqual(parts.band04.deform,parts.band.deform);
    assert.equal(parts.owner,undefined);
  }
});
test('X02 · 跨皮肤重名序列缺少唯一选择，报告损失并保留设置附件',()=>{
  const f=sequenceFixture();
  f.data.skins.push({name:'holiday',attachments:{sleeve:{band:{width:80,height:40}}}});
  const {report}=prepareImport(f.model,format,f.data,f.options);
  assert.equal(report.sequences.attachments,0);
  assert.ok(report.losses.some(s=>s.includes('共用序列帧名称')));
  assert.equal(f.model.revision,0);
});
