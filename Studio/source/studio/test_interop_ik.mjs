import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {blankProject} from './project-settings.mjs';
import {documentSession,sample} from './model.mjs';
import {animatedSkeleton} from './animated-skeleton.mjs';
import {propertiesAt} from './property-tracks.mjs';
import {outfitActivation} from './outfit-activation.mjs';
import {exportFormat,prepareImport} from './interop.mjs';
import {neighbor32} from './interop-spine-tracks.mjs';

const source=JSON.parse(fs.readFileSync(new URL('test_interop_ik.json',import.meta.url)));
const fmt='spine-4.2';
function load(data,animation='wave'){
  const model=blankProject('拾取',128,128),s=documentSession(model);
  const {report,command}=prepareImport(model,fmt,data,{animation});
  s.dispatch(command);
  return {s,model,report};
}

test('IK 目标、曲线、弯向离散开关、变形前缩放和部分权重可逐轨导回',()=>{
  const d=structuredClone(source);
  d.animations.wave.bones.base={scalex:[{value:1.1},{time:1,value:1.7}]};
  const {s,model,report}=load(d);
  assert.equal(report.constraints,2);assert.deepEqual(report.losses,[]);
  const [aim,needle]=model.rig.constraints;
  assert.deepEqual([aim.targetBone,aim.solver,aim.bend],['pick','axis',1]);
  assert.equal(needle.compress,true);
  const before=t=>propertiesAt(model,t);
  assert.equal(before(.25).bones.base.scaleX,1.25);
  assert.equal(before(neighbor32(.7,-1)).constraints[aim.id].bend,1);
  assert.equal(before(Math.fround(.7)).constraints[aim.id].bend,-1);
  const row=model.animation.propertyTracks.find(r=>r.target===aim.id&&r.channel==='bend');
  s.dispatch({op:'property-key',id:row.id,time:.375,value:-1,curve:'step'});
  const result=exportFormat(model,fmt);
  assert.deepEqual(result.report.losses,[]);
  const modified=result.data.animations.wave.ik.aim.find(k=>k.time===.375);
  assert.equal(modified.bendPositive,true);
  assert.ok(modified.mix>.5&&modified.mix<1);
  const clone=load(JSON.parse(JSON.stringify(result.data))).model;
  for(const label of Object.keys(source.animations)){
    function solve(doc){
      if(label!=='wave')doc={...doc,animation:doc.animation.clips.find(c=>c.label===label)};
      const run=animatedSkeleton(doc);
      return t=>run(sample(doc,t),propertiesAt(doc,t)).world;
    }
    const a=solve(model),b=solve(clone);
    const duration=model.animation.clips.find(c=>c.label===label).duration;
    const times=[...Array.from({length:101},(_,i)=>duration*(i/100)),neighbor32(.375,-1),.375,neighbor32(.375,1)];
    for(const t of times){
      const actual=b(t);
      for(const [id,m] of a(t))m.forEach((v,j)=>assert.ok(Math.abs(v-actual.get(id)[j])<1e-5,label+'/'+id+'/'+t));
    }
  }
  s.dispatch({op:'undo'});
  assert.equal(before(.4).constraints[aim.id].bend,1);
});

test('仅启用约束的衣装可穿脱，保存和再导入识别归属',()=>{
  const d=structuredClone(source);
  d.ik[0].skin=true;d.skins.push({name:'needle-only',ik:['needle'],attachments:{}});
  const {s,model,report}=load(d);
  assert.deepEqual(report.losses,[]);
  const {rig}=model,id=rig.constraints[1].id;
  assert.equal(outfitActivation(rig).constraints.has(id),false);
  s.dispatch({op:'outfit.use',ids:[rig.outfits[0].id]});
  assert.equal(outfitActivation(rig).constraints.has(id),true);
  s.dispatch({op:'undo'});
  const {data}=exportFormat(model,fmt);
  assert.deepEqual(data.skins[0].ik,['needle']);assert.ok(data.ik[1].skin);
  assert.deepEqual(load(data).model.rig.outfits[0].constraints,[id]);
});

test('缺少目标、子骨未完整继承、不可用控制以名称提示，导入其余动作',()=>{
  const d=structuredClone(source);
  d.ik[0].target='not-found';
  d.bones[2].inherit='onlyTranslation';
  const {report}=load(d);
  assert.equal(report.constraints,0);
  assert.ok(report.losses.some(l=>l.includes('ik/aim')&&l.includes('完整继承')));
  assert.ok(report.losses.some(l=>l.includes('ik/needle')&&l.includes('目标骨')));
  const {model}=load(source);
  model.rig.constraints[0].preserveVolume=true;
  assert.ok(exportFormat(model,fmt).report.losses.some(l=>l.includes('保面积')));
});
