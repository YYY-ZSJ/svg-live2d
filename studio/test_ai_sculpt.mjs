import test from 'node:test';
import assert from 'node:assert/strict';
import {documentSession} from './model.mjs';
import {blankProject} from './project-settings.mjs';
import {prepareEdit} from './ai-task.mjs';
import {findItems} from './ai-query.mjs';
import {materialSamples} from './ai-weights-plan.mjs';
import {at} from './geometry.mjs';
import {signedArea} from './keyforms.mjs';

function sheet(){
  const model=blankProject('纸样',200,180);
  model.source.svg.push(['g',{id:'mount',transform:'translate(135 25) rotate(90)'},
    ['path',{id:'lace',d:'M0 0H100V100H0Z M20 20V80H80V20Z',fill:'#091321'}]]);
  return documentSession(model);
}

const input=()=>({target:'lace',grid:[8,8],forms:{lean:[[85,75,27,23,3,-2]]}});
const pose=request=>prepareEdit(sheet(),{sculpt:request,cues:[{at:.5,values:{lean:1}}]});

test('画幅修形在旋转的父组下保留原画，混合后移动量与根坐标一致',()=>{
  const s=sheet(),before=structuredClone(s.model);
  const request={sculpt:input(),cues:[{at:.5,values:{lean:1}}],expect:[{at:.5,values:{lean:1}}]};
  const {command,result}=prepareEdit(s,request);
  assert.equal(result.sculpt.check.folds,0);
  assert.equal(result.sculpt.vertices,81);
  assert.deepEqual(s.model,before);
  s.dispatch(command);
  const opened=documentSession(JSON.parse(JSON.stringify(s.model)));
  assert.deepEqual(opened.model.source,before.source);
  const skin=opened.model.rig.skins[0];
  assert.equal(skin.render,'path');
  const sample=materialSamples(opened.model,new Set([skin.id]));
  const track=t=>{
    const {state}=sample(t)[0];
    return at(state.base,state.points[40]).map(v=>+v.toFixed(8));
  };
  assert.deepEqual(track(0),[85,75]);
  assert.deepEqual(track(.5),[88,73]);
  assert.equal(findItems(opened.model,{kind:'forms',q:'lean'}).items[0].target,'lace');
  opened.dispatch({op:'undo'});
  assert.deepEqual(opened.model.rig,before.rig);
  opened.dispatch({op:'redo'});
  assert.deepEqual(opened.model.rig,s.model.rig);
});

test('细节区聚点保留总点数、外框与三角方向，笔触空选和翻面按参数拒绝',()=>{
  const spec={...input(),detail:[65,55,40,40]};
  const mesh=pose(spec).draft.model.rig.skins[0].mesh;
  assert.equal(mesh.vertices.length,81);
  assert.ok(mesh.triangles.every(tri=>signedArea(tri.map(i=>mesh.vertices[i]))>0));
  assert.deepEqual(mesh.vertices.at(0),[-4,-4]);
  assert.deepEqual(mesh.vertices.at(-1),[104,104]);
  assert.ok(mesh.vertices.filter(v=>v.every(n=>n>=30&&n<=70)).length>9);
  assert.throws(()=>pose({...spec,grid:[24,38]}),e=>e.at==='sculpt.grid'&&/1 到 32/.test(e.message));
  assert.throws(()=>pose({...spec,detail:[1000,0,10,10]}),e=>e.at==='sculpt.detail'&&/没有覆盖/.test(e.message));
  assert.throws(()=>pose({...spec,forms:{lean:[...spec.forms.lean,[0,0,5,5,1,1]]}}),/lean\[1\].*未推动/);
  assert.throws(()=>pose({...spec,forms:{lean:[[85,75,27,23,75,0]]}}),e=>e.at==='sculpt.forms.lean'&&/翻面/.test(e.message));
});

test('只修指定参数，保留复合路径与独立控制，保护人工关键形和已存在的网格',()=>{
  const a=input(),tilt={center:[85,75],radius:[38,31],angle:8,scale:[.86,1],core:.4};
  a.forms.bend=[tilt];
  const initial=pose(a),s=documentSession(initial.draft.model);
  const edit={sculpt:{target:'lace',forms:{lean:[[85,75,26,23,1,1]]}}};
  const updated=prepareEdit(s,edit);
  assert.equal(updated.result.commands,1);
  const m=updated.draft.model;
  assert.deepEqual(m.source,s.model.source);
  assert.deepEqual(m.rig.forms[1],s.model.rig.forms[1]);
  assert.notDeepEqual(m.rig.forms[0],s.model.rig.forms[0]);
  assert.throws(()=>prepareEdit(s,{sculpt:input()}),/已有网格/);
  s.model.rig.forms[0].keys[0].locked=true;
  assert.throws(()=>prepareEdit(s,edit),/手调格点/);
});

test('两个单独合格的控制叠加后折叠，最终运动检查返回目标与时刻',()=>{
  const d=input(),move=[[85,75,20,20,10,0]];
  d.forms={lean:move,blink:move};
  const task={sculpt:d,cues:[{at:.5,values:{lean:1,blink:1}}]};
  const s=sheet();
  assert.throws(()=>prepareEdit(s,task),e=>e.at==='sculpt.check'&&/lace.*秒/.test(e.message));
  assert.equal(s.model.revision,0);
  task.cues[0].values.blink=0;
  assert.equal(prepareEdit(s,task).result.sculpt.check.unresolved,0);
});
