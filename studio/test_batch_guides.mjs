import test from 'node:test';
import assert from 'node:assert/strict';
import {curvedRibbon} from './ai-ribbon.fixture.mjs';
import {documentSession} from './model.mjs';
import {createInstance,loadModel} from './web-runtime.mjs';
import {batchIssue} from './batch-atlas.mjs';
import {materialPlan} from './ai-weights-plan.mjs';
import {surfaceEvaluator} from './surface-evaluator.mjs';

function straight(){
  const {model}=curvedRibbon();
  const path=model.source.svg.at(-1);
  path[1].d='M0 0H80';path[1].transform='translate(3,7) scale(1.5,1)';
  model.rig.constraints[0].position=25;
  model.animation.propertyTracks=[];
  return model;
}

test('source guide uses original drawing units in independent SDK instances and surfaces',()=>{
  const model=straight();
  model.animation.propertyTracks=[{id:'distance',kind:'constraint',target:'follow',channel:'position',keys:[[0,25,'linear'],[1,75]]}];
  const shared=loadModel(documentSession(model).model);
  assert.equal(batchIssue(shared),undefined);
  const plan=materialPlan(shared);
  const actors=[createInstance(shared),createInstance(shared,{renderer:m=>({draw:surfaceEvaluator(m,plan).evaluateFrame})})];
  for(const [i,t] of [[0,0],[1,1],[0,.3],[1,.7],[0,1],[1,0]]){
    const result=actors[i].seek(t);
    const matrix=(result.modeling??result.frame).bones.carrier;
    assert.ok(Math.abs(matrix[4]-(33+t*60))<1e-8&&Math.abs(matrix[5]-7)<1e-8);
  }
  for(const actor of actors)actor.dispose();
});

test('a guide with unmeasured CSS geometry cannot silently fall back to identity',()=>{
  const model=straight();
  model.source.svg.at(-1)[1].style='transform:translate(20px,10px)';
  assert.throws(()=>createInstance(loadModel(model)),/源导向 guide/);
});
