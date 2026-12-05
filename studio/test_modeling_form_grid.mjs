import assert from 'node:assert/strict';
import test from 'node:test';
import {gridCommands} from './modeling-form-grid.mjs';
import {documentSession} from './model.mjs';
import {modelingFixture} from './test_modeling_fixture.mjs';

const axes=[{parameter:'turn',keys:[-1,0,1]},{parameter:'newLean',keys:[2,3,7]}];
const config={id:'detail',target:'sleeve',axes,bounds:[0,0,25,18],pivot:[10,8],cols:2,rows:2};

test('one grid transaction retains an existing weighted mesh, parameter defaults and revisions',()=>{
  const s=documentSession(modelingFixture()),m=s.model;
  const before={skins:structuredClone(m.rig.skins),parameters:structuredClone(m.rig.parameters)};
  const command=gridCommands(m,config);
  assert.deepEqual(command.commands.map(c=>c.op),['param.set','form.set']);
  s.dispatch(command);
  assert.deepEqual(m.rig.skins,before.skins);assert.deepEqual(m.rig.parameters.turn,before.parameters.turn);
  assert.equal(m.rig.parameters.newLean.default,2);assert.deepEqual(m.rig.forms.at(-1).axes,axes);
  assert.throws(()=>s.dispatch(command),/版本冲突/);assert.throws(()=>gridCommands(m,config),/已存在/);
  s.dispatch({op:'undo'});assert.deepEqual(m.rig.parameters,before.parameters);assert.ok(m.rig.forms.every(f=>f.id!=='detail'));
  s.dispatch({op:'redo'});assert.deepEqual(documentSession(structuredClone(m)).model.rig.forms,m.rig.forms);
});

test('new cage on an existing rigid target preserves its weights; bad grids leave the project untouched',()=>{
  const s=documentSession(modelingFixture()),m=s.model,rigid=m.rig.skins.find(t=>!t.mesh);
  const c={...config,target:rigid.target};
  const before=structuredClone(m.rig);
  for(const bad of [{axes:[axes[0],axes[0]]},{axes:[axes[0],{parameter:'new',keys:[1,1]}]},
    {axes:[{parameter:'turn',keys:[-500,500]},axes[1]]},{cols:0},{bounds:[0,0,0,2]}]){
    assert.throws(()=>gridCommands(m,{...c,...bad}));assert.deepEqual(m.rig,before);
  }
  const cmd=gridCommands(m,c);
  const skin=cmd.commands.find(a=>a.op==='skin.set').value;
  assert.deepEqual(skin.weights,rigid.weights);assert.equal(skin.id,rigid.id);
  assert.deepEqual(skin.mesh.vertices[4],[12.5,9]);
  s.dispatch(cmd);assert.equal(m.rig.skins.length,before.skins.length);
  s.dispatch({op:'undo'});assert.deepEqual(m.rig,before);
});


test('transfer copies the authored corner even with its playback influence at zero',()=>{
  const s=documentSession(modelingFixture()),f={id:'corner',target:'sleeve',axes:[{parameter:'turn',keys:[-1,1]}],keys:[{at:[1],value:{move:[9,2]}}]};
  s.dispatch({op:'form.set',value:f});s.dispatch({op:'form.influence',id:f.id,parameter:'turn',range:[-1,-1,0]});
  s.dispatch({op:'form.transfer',source:f.id,id:f.id,from:[1],at:[-1]});
  assert.deepEqual(s.model.rig.forms.find(v=>v.id===f.id).keys.find(k=>k.at[0]===-1).value.move,[9,2]);
});
