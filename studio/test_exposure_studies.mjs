import test from 'node:test';
import assert from 'node:assert/strict';
import {documentSession} from './model.mjs';
import {blankProject} from './project-settings.mjs';
import {checkStudyTargets,exposureSamples} from './exposure-studies.mjs';
import {limitPoses} from './exposure-range.mjs';
import {prepareArea} from './exposure-area.mjs';

test('contact checks share export timing, include the endpoint and retain extra samples',()=>{
  const input={from:.25,to:.8,fps:4,times:[.6,.5],poses:{left:{angle:-4}}};
  const result=prepareArea(input,1),samples=exposureSamples(result,{});
  assert.deepEqual(samples.slice(0,-1).map(s=>s.time),[.25,.5,.6,.75,.8]);
  assert.deepEqual(samples.at(-1),{name:'left',pose:{angle:-4}});
  assert.deepEqual(input.times,[.6,.5]);
  assert.equal(result.fps,undefined);
  assert.throws(()=>prepareArea({from:.5},1),/fps/);
  assert.throws(()=>prepareArea({...input,to:2},1),/帧率/);
});

function scene(){
  const model=blankProject('Garment',32,32);
  model.source.svg.push(['g',{id:'garment'},['path',{id:'cloth',d:'M0 0H20V20Z'}]],['path',{id:'sleeve',d:'M0 0H12V12Z'}]);
  return documentSession(model);
}
const rule={id:'hem',material:'cloth',back:'garment',front:'sleeve',evidence:'shared garment edge',times:[0,1,4],
  roi:[[0,0],[12,0],[7,8]],coverage:'material-contour',contourMode:'unsplit'};

test('preflight covers independent and opposite limits, without creating animation keys',()=>{
  const s=scene(),parameters={hem:{min:-3,max:3},leg:{min:0,max:1}};
  for(const [id,value] of Object.entries(parameters))s.dispatch({op:'param.set',id,value,initial:0});
  const poses=limitPoses(parameters,['hem','leg']);
  assert.deepEqual(Object.values(poses),[{hem:-3},{hem:3},{leg:1},{hem:-3,leg:1},{hem:3,leg:1}]);
  const {times,...base}=rule,study={...base,poses};
  const before=structuredClone(s.model.animation);
  s.dispatch({op:'exposure.saveStudy',rule:study});
  const opened=documentSession(structuredClone(s.model));
  assert.deepEqual(opened.model.animation,before);
  const samples=exposureSamples(opened.model.exposureStudies[0],{hem:0,leg:0});
  assert.equal(samples.length,5);assert.deepEqual(samples[0].pose,{hem:-3,leg:0});
  assert.deepEqual(exposureSamples({...study,times:[3,0,3]},{}).slice(0,2),[{time:0},{time:3}]);
  for(const poses of [{},{one:{}},{one:{leg:2}},{one:{missing:1}},{' ':{leg:1}},[],null]){
    assert.throws(()=>s.dispatch({op:'exposure.saveStudy',rule:{...base,poses}}),/姿态|参数/);
  }
  s.dispatch({op:'driver.set',target:'leg',source:'hem',keys:[[-3,0],[3,1]]});
  assert.throws(()=>s.dispatch({op:'exposure.saveStudy',rule:study}),/受参数驱动/);
});

test('study conditions survive preview, update, reopening and history separately from rendered repairs',()=>{
  const session=scene(),cmd={op:'exposure.saveStudy',rule};
  const original=structuredClone(session.model.source);
  assert.deepEqual(session.preview(cmd).model.exposureStudies,[rule]);assert.equal(session.model.exposureStudies,undefined);
  session.dispatch(cmd);
  const updated={...rule,roi:[[1,2],[12,0],[7,8]],resolution:256,contourMode:'source-span'};
  session.dispatch({...cmd,rule:updated});
  assert.deepEqual(session.model.exposureStudies,[updated]);assert.equal(session.model.exposures,undefined);
  const opened=documentSession(JSON.parse(JSON.stringify(session.model)));
  opened.dispatch({op:'undo'});assert.deepEqual(opened.model.exposureStudies,[rule]);
  opened.dispatch({op:'redo'});assert.deepEqual(opened.model.exposureStudies,[updated]);
  opened.dispatch({op:'exposure.removeStudy',id:'hem'});assert.deepEqual(opened.model.exposureStudies,[]);
  opened.dispatch({op:'undo'});assert.deepEqual(opened.model.exposureStudies,[updated]);
  assert.deepEqual(opened.model.source,original);
});

test('saving checks source ownership, ROI, time and rest parameters atomically; old studies remain inspectable across source edits',()=>{
  const s=scene(),cmd={op:'exposure.saveStudy',rule};
  for(const [fields,error] of [[{front:'garment'},/独立/],[{material:'sleeve'},/归属/],[{front:'missing'},/接触对象不存在/],
    [{roi:[[2,0],[2,1],[2,2]]},/面积/],[{rest:{missing:0}},/参数不存在/],[{times:[5]},/动画长度/]]){
    assert.throws(()=>s.dispatch({...cmd,rule:{...rule,...fields}}),error);
    assert.equal(s.model.revision,0);
  }
  assert.throws(()=>s.dispatch({op:'batch',commands:[cmd,{...cmd,rule:{...rule,id:'bad',times:[9]}}]}),/动画长度/);
  assert.equal(s.model.exposureStudies,undefined);
  s.dispatch(cmd);s.dispatch({op:'delete',id:'sleeve'});
  const opened=documentSession(structuredClone(s.model));
  assert.deepEqual(opened.model.exposureStudies,[rule]);
  assert.throws(()=>checkStudyTargets(opened.model,opened.index,rule),/sleeve/);
  opened.dispatch({op:'undo'});checkStudyTargets(opened.model,opened.index,rule);
});
