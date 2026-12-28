import test from 'node:test';
import assert from 'node:assert/strict';
import {captureForms,importForms} from './form-template.mjs';
import {prepareImport} from './interop.mjs';
import {documentSession,sample} from './model.mjs';
import {modelingFixture} from './test_modeling_fixture.mjs';

test('A09 · 按局部比例镜像迁移，缺失对象跳过，原工程未动',()=>{
  const a=modelingFixture(),b=modelingFixture(),s=documentSession(b),before=structuredClone(a);
  const tpl=captureForms(a,['bulge','glint'],()=>[0,0,10,10]);
  const r=importForms(b,s.index,tpl,()=>[20,10,30,20],{parts:{sleeve:'missing',ring:'palm'},mirror:true});
  assert.equal(r.skipped.length,1);assert.equal(r.command.commands.length,1);
  s.dispatch(r.command);const f=b.rig.forms.at(-1);
  assert.equal(f.target,'palm');assert.deepEqual(f.keys[0].value.move,[-6,-2]);assert.deepEqual(f.pivot,[50,10]);
  s.dispatch({op:'undo'});assert.deepEqual(a,before);assert.deepEqual(b.rig.forms,a.rig.forms);
});

test('X03 · motion3 参数曲线和余弦淡入淡出按时刻比对，保留缺失项',()=>{
  const m=modelingFixture();m.animation.tracks={};
  const s=documentSession(m);
  const data={Version:3,Meta:{Duration:2,FadeInTime:.4,FadeOutTime:.4},Curves:[
    {Target:'Parameter',Id:'ParamAngleX',Segments:[0,0,1,.25,5,.75,15,1,20,0,2,20]},
    {Target:'Parameter',Id:'blink',Segments:[0,0,3,1,1,2,2,0]},
    {Target:'Model',Id:'LipSync',Segments:[0,0]}]};
  const r=prepareImport(m,'cubism-motion3',data,{id:'turn',layer:'take',map:{ParamAngleX:'turn',blink:'smile'}});
  assert.equal(r.report.losses.length,1);s.dispatch(r.command);
  for(let i=0;i<=100;i++){
    const t=i/50,w=(1-Math.cos(Math.PI*Math.min(1,t/.4,(2-t)/.4)))/2;
    assert.ok(Math.abs(sample(m,t).turn-Math.min(t,1)*20*w)<1e-6);
  }
  assert.equal(sample(m,.5).smile,1);assert.equal(sample(m,0).smile,0);
  s.dispatch({op:'undo'});assert.ok(!m.animation.clips?.length);
  const ex=prepareImport(m,'cubism-exp3',{FadeInTime:0,FadeOutTime:0,Parameters:[{Id:'smile',Blend:'Overwrite',Value:.65},{Id:'turn',Blend:'Multiply',Value:.1}]},{layer:'face'});
  assert.equal(ex.report.losses.length,0);s.dispatch(ex.command);assert.equal(sample(m,.5).smile,.65);
});
