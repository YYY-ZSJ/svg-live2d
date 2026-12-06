import test from 'node:test';
import assert from 'node:assert/strict';
import {documentSession} from './model.mjs';
import {blankProject} from './project-settings.mjs';
import {checkStudyTargets} from './exposure-studies.mjs';

function scene(){
  const model=blankProject('Garment',32,32);
  model.source.svg.push(['g',{id:'garment'},['path',{id:'cloth',d:'M0 0H20V20Z'}]],['path',{id:'sleeve',d:'M0 0H12V12Z'}]);
  return documentSession(model);
}
const rule={id:'hem',material:'cloth',back:'garment',front:'sleeve',evidence:'shared garment edge',times:[0,1,4],
  roi:[[0,0],[12,0],[7,8]],coverage:'material-contour',contourMode:'unsplit'};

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
