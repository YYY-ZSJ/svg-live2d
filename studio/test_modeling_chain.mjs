import test from 'node:test';
import assert from 'node:assert/strict';
import {blankProject} from './project-settings.mjs';
import {documentSession} from './model.mjs';
import {at} from './geometry.mjs';
import {restBoneFrames} from './skeleton.mjs';
import {targetFromRoot} from './modeling-chain.mjs';

const close=(a,b)=>assert.ok(Math.hypot(a[0]-b[0],a[1]-b[1])<1e-10,JSON.stringify({a,b}));
test('static scene points define a complete chain under an animated affine parent in one transaction',()=>{
  const model=blankProject('chain',160,110),s=documentSession(model);
  s.dispatch({op:'param.set',id:'lean',value:{min:-1,max:1,default:0},initial:1});
  s.dispatch({op:'skeleton.set',value:{id:'body',x:50,y:38,length:17,angle:33,scaleX:-1.4,scaleY:.73,shear:18,drivers:{angle:[{parameter:'lean',gain:24}]}}});
  const input={op:'skeleton.chain',parent:'body',ids:['upper','lower','palm'],points:[[20,29],[44,63],[86,56],[99,45]]};
  const before=model.history.cursor;s.dispatch(input);
  const check=m=>{
    const {world}=restBoneFrames(m.rig.bones);
    for(const [i,id] of input.ids.entries()){
      const b=m.rig.bones.find(row=>row.id===id);assert.equal(b.parent,i?input.ids[i-1]:'body');
      close(at(world.get(id),[0,0]),input.points[i]);close(at(world.get(id),[b.length,0]),input.points[i+1]);
    }
  };
  check(model);assert.equal(model.history.cursor,before+1);
  const saved=JSON.parse(JSON.stringify(model));documentSession(saved);check(saved);
  s.dispatch({op:'undo'});assert.equal(model.rig.bones.length,1);s.dispatch({op:'redo'});check(model);
  const original=JSON.stringify(model);
  for(const different of [{ids:['upper','new','fresh']},{ids:['x','x','z']},{parent:'absent'},
    {ids:['a','b','c'],points:[[0,0],[4,0],[4,0],[5,3]]},{points:[[1,0]]}]) {
    assert.throws(()=>s.dispatch({...input,...different}));assert.equal(JSON.stringify(model),original);
  }
});
test('picking a moved target subtracts parameter displacement in root coordinates before inversion',()=>{
  const rig={parameters:{pose:{min:0,max:5,default:2}}};
  const constraint={targetBone:'handle',drivers:{x:[{parameter:'pose',gain:3}],y:[{parameter:'pose',gain:-1.5}]}};
  const report={pose:{pose:4},modeling:{bones:{handle:[0,2,-3,.5,91,34]}}};
  // Local (4,7) maps to (70,45.5); the current parameter adds (6,-3).
  close(targetFromRoot(rig,constraint,[76,42.5],report),[4,7]);
  close(targetFromRoot(rig,{...constraint,targetBone:undefined},[76,42.5],report),[70,45.5]);
});
