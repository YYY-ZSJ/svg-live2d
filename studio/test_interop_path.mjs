import test from 'node:test';
import assert from 'node:assert/strict';
import {blankProject} from './project-settings.mjs';
import {documentSession,sample} from './model.mjs';
import {animatedSkeleton} from './animated-skeleton.mjs';
import {propertiesAt} from './property-tracks.mjs';
import {propertyKey} from './control-key.mjs';
import {exportFormat,prepareImport} from './interop.mjs';
import {fixture,weightedPath,pathCases} from './test_interop_path_fixture.mjs';
import {mixProjection} from './bone-projection.mjs';

const format='spine-4.2';
function transfer(src,origin=[160,108]){
  const model=blankProject('路径伸缩',320,216),session=documentSession(model);
  const {command,report}=prepareImport(model,format,src,{origin,animation:Object.keys(src.animations)[0]});
  session.dispatch(command);
  return {model,session,report};
}
function compare(first,second,times){
  const a=animatedSkeleton(first),b=animatedSkeleton(second);
  for(const t of times){
    const w=a(sample(first,t),propertiesAt(first,t)).world;
    const v=b(sample(second,t),propertiesAt(second,t)).world;
    for(const [id,m] of w)for(const [i,value] of m.entries()){
      const d=Math.abs(v.get(id)[i]-value);
      assert.ok(d<1e-6,[id,t,i,d].join(' / '));
    }
  }
}

test('192 组时距、开闭与方向组合经过原生工程重开和外部往返',()=>{
  let count=0;
  for(const src of pathCases()){
    const {model,report}=transfer(src);
    assert.deepEqual(report.losses,[]);
    assert.equal(report.paths,1);
    assert.equal(report.pathDeforms,1);
    const copy=documentSession(JSON.parse(JSON.stringify(model))).model;
    const saved=exportFormat(copy,format);
    assert.deepEqual(saved.report.losses,[]);
    const back=transfer(JSON.parse(JSON.stringify(saved.data)));
    compare(model,back.model,[0,.125,.417,.63,.75,.83,.994,1]);
    count++;
  }
  assert.equal(count,192);
});

test('多骨路径的独立修正、可编辑分轴动画、百分比与撤销',()=>{
  const src=weightedPath(fixture());
  const {model,session}=transfer(src);
  const [rule]=model.rig.constraints;
  assert.equal(rule.space,'world');
  assert.equal(rule.spacing,30);
  assert.equal(rule.angleBone,'left');
  assert.equal(rule.guide.weights[2].right,.25);
  const row=model.animation.propertyTracks.find(r=>r.kind==='path');
  assert.ok(row.keys[1][1][2][2]);
  session.dispatch(propertyKey(model,'constraint',rule.id,'position',.5,18));
  session.dispatch(propertyKey(model,'constraint',rule.id,'translateMixY',.35,.28));
  const {data,report}=exportFormat(model,format);
  assert.equal(report.paths,1);
  const keys=data.animations.slide.path.chain;
  assert.equal(keys.position[1].value,.18);
  assert.equal(keys.position.at(-1).value,.12);
  assert.equal(keys.mix[1].mixY,.28);
  const deform=data.animations.slide.attachments.default.rail.r.deform[1];
  assert.equal(deform.offset,8);
  assert.equal(deform.vertices.length,8);
  compare(model,transfer(data).model,Array.from({length:121},(_,i)=>i/120));
  session.dispatch({op:'undo'});
  session.dispatch({op:'undo'});
  compare(model,transfer(src).model,[0,.41,.63,1]);
});

test('原生三次路径可添加辅助端点导出，悬空槽位和切换路径明确提示',()=>{
  const {model}=transfer(fixture());
  const [rule]=model.rig.constraints;
  delete model.interop;
  model.rig.slots=[];
  model.animation.propertyTracks=model.animation.propertyTracks.filter(r=>r.kind!=='path');
  rule.guide={vertices:rule.guide.vertices.slice(1,-1),curve:'cubic'};
  const {data,report}=exportFormat(model,format);
  assert.equal(report.paths,1);
  assert.equal(data.slots[0].name,data.path[0].target);
  const guide=data.skins[0].attachments[data.path[0].target][rule.id];
  assert.equal(guide.vertexCount,6);
  assert.equal(guide.lengths.length,2);
  const back=transfer(data);
  assert.equal(back.report.paths,1);
  const old=transfer(fixture()).model;
  old.rig.slots=[];
  const broken=exportFormat(old,format);
  assert.equal(broken.report.paths,0);
  assert.ok(broken.report.losses.some(l=>l.includes('关联的槽位')));
  const switched=fixture();
  switched.animations.slide.slots={rail:{attachment:[{time:.4,name:null}]}};
  const rejected=transfer(switched).report;
  assert.ok(rejected.losses.some(l=>l.includes('动态切换路径')));
});

test('极小投影轴按原值参与约束，不在权重为一时被相减吞掉',()=>{
  for(const mode of ['replace','add']){
    const target={},value=2**-150;
    mixProjection(target,'scaleX',value,1,mode);
    assert.equal(target.scaleX,value);
  }
});
