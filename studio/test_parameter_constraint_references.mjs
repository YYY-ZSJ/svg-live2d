import test from 'node:test';
import assert from 'node:assert/strict';
import {modelingFixture} from './test_modeling_fixture.mjs';
import {documentSession,sample} from './model.mjs';
import {planParameterRename} from './parameter-rename.mjs';
import {makeSkeleton} from './skeleton.mjs';
import {pathGuide} from './skeleton-path.mjs';
import {bindSlots} from './modeling-outfits.mjs';

function filmed(model,guide){
  const solve=makeSkeleton(model.rig,()=>guide),slot=bindSlots(model.rig);
  return Array.from({length:73},(_,i)=>{
    const pose=sample(model,i/24),result=solve(pose);
    return {hand:result.world.get('lower'),aim:result.ik.aim.final.tip,
      lead:result.paths.follow.targets[0].distance,cuff:slot(pose).slots.wardrobe};
  });
}

test('参数改名 · 套装、IK 和路径共用参数，一次交换后重新取样、撤销和保存回编',()=>{
  const model=modelingFixture(),d='M25 50 Q72 12 146 45';
  model.source.svg.push(['path',{id:'guide',d}]);
  const session=documentSession(model),drive=(parameter,gain)=>[{parameter,gain}];
  session.dispatch({op:'track',name:'smile',keys:[[0,.8],[1.5,.1],[3,.6]]});
  session.dispatch({op:'constraint.set',value:{id:'follow',type:'path',path:'guide',bones:['upper'],
    drivers:{position:drive('wardrobe',24),translateMix:drive('smile',-.6)}}});
  session.dispatch({op:'constraint.set',value:{id:'aim',type:'ik',target:[121,44],bones:['lower'],
    drivers:{x:drive('smile',8),y:drive('wardrobe',21)}}});
  const map={wardrobe:'smile',smile:'wardrobe'},before=structuredClone(model),guide=pathGuide(d);
  const shots=filmed(before,guide),refs=planParameterRename(model,map).references;
  assert.equal(refs.filter(r=>r.path.startsWith('rig/constraints/')).length,4);
  assert.notDeepEqual(shots[0].aim,shots[36].aim);
  assert.notEqual(shots[0].lead,shots[36].lead);
  assert.notEqual(shots[0].cuff,shots[36].cuff);
  session.dispatch({op:'param.rename',map});
  assert.deepEqual(filmed(model,guide),shots);
  assert.equal(model.rig.slots[0].id,'wardrobe');
  assert.equal(model.rig.slots[0].parameter,'smile');
  session.dispatch({op:'undo'});
  for(const key of ['source','rig','animation','pose'])assert.deepEqual(model[key],before[key]);
  session.dispatch({op:'redo'});
  const reopened=documentSession(JSON.parse(JSON.stringify(model)));
  assert.deepEqual(filmed(reopened.model,guide),shots);
  reopened.dispatch({op:'track',name:'smile',keys:[[0,0],[3,0]]});
  assert.notDeepEqual(filmed(reopened.model,guide)[36],shots[36]);
  reopened.dispatch({op:'undo'});
  assert.deepEqual(filmed(reopened.model,guide),shots);
});
