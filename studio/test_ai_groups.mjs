import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {documentSession} from './model.mjs';
import {prepareEdit} from './ai-task.mjs';
import {nativeGuide} from './ai-native-guide.mjs';
import {sampleItems} from './ai-query.mjs';
import {createInstance,loadModel} from './web-runtime.mjs';

const {file,example}=nativeGuide.group;
const start=()=>documentSession(JSON.parse(fs.readFileSync(new URL(file,import.meta.url))));
const children=g=>g.slice(2).filter(Array.isArray).map(n=>n[1].id);
const contents=({source,rig,animation,pose})=>({source,rig,animation,pose});

test('同批命名和嵌套编组共用网格，局部矩阵、动作和原来分步做相同，一步撤销',()=>{
  const s=start(),before=structuredClone(s.model);
  const {identify,groups,rig}=structuredClone(example);
  const {command,draft,result}=prepareEdit(s,{identify,groups,rig});
  assert.deepEqual(s.model,before);
  assert.equal(result.rig.check.ok,true);
  assert.equal(result.rig.vertices,40);
  assert.deepEqual(command.commands.find(c=>c.op==='skin.auto').localToRoot,[1,0,0,1,20,40]);
  const staged=start();
  const ops=Object.entries(groups).map(([id,members])=>({op:'group',id,members}));
  staged.dispatch(prepareEdit(staged,{identify,ops}).command);
  staged.dispatch(prepareEdit(staged,{rig}).command);
  assert.equal(staged.model.history.cursor,2);
  assert.deepEqual(contents(draft.model),contents(staged.model));
  s.dispatch(command);
  const loaded=documentSession(JSON.parse(JSON.stringify(s.model)));
  assert.equal(loaded.model.history.cursor,1);
  assert.deepEqual(contents(loaded.model),contents(staged.model));
  const parent=loaded.model.source.svg.at(-1),limb=parent[2];
  assert.deepEqual(children(parent),['limb','hub']);
  assert.deepEqual(children(limb),['badge','sleeve','hand']);
  assert.deepEqual(children(limb[2]),['rim','disk']);
  const actor=createInstance(loadModel(loaded.model));
  for(let i=0;i<=60;i++){
    const {target,tip}=actor.seek(i/60).modeling.ik['arm.ik'].final;
    if(i===30)assert.deepEqual(target,[95,85]);
    assert.ok(Math.hypot(tip[0]-target[0],tip[1]-target[1])<1e-7);
  }
  loaded.dispatch({op:'undo'});
  assert.deepEqual(contents(loaded.model),contents(before));
  loaded.dispatch({op:'redo'});
  assert.deepEqual(contents(loaded.model),contents(s.model));
});

test('行序反写仍按原画顺序，祖先变换下可直接挂点并播到预定角度',()=>{
  const s=start();
  const pin={target:'glove',kind:'accessory',root:[20,40],tip:[130,45],angle:15,at:.6};
  const {draft,result}=prepareEdit(s,{groups:{glove:['hand','sleeve']},pin});
  const parent=draft.model.source.svg.at(-1);
  assert.deepEqual(children(parent[4]),['sleeve','hand']);
  assert.deepEqual(result.pin.parts[0].root,[20,40]);
  const {rows}=sampleItems(draft.model,{times:[0,.6,1],params:['swing1']});
  assert.deepEqual(rows.map(([,a])=>Math.round(a)),[0,15,0]);
});

test('第二个组失败能定位，已命名的绘片与第一个组都不落盘',()=>{
  const s=start(),before=structuredClone(s.model),{identify,groups:{badge},rig}=example;
  for(const [limb,why] of [
    [['sleeve','missing'],/missing/],[['sleeve','elbowRivet'],/同一父层/],
    [['rim','sleeve'],/同一父层/],[['sleeve','hub'],/连续/],
    [['sleeve','sleeve'],/不同的同级/],[[],/同级/],[null,/列表/],[[42],/列表/]
  ]){
    for(const withRig of [false,true]){
      const spec={identify,groups:{badge,limb},...withRig&&{rig}};
      assert.throws(()=>prepareEdit(s,spec),e=>e.at==='groups.limb'&&why.test(e.message));
      assert.deepEqual(s.model,before);
    }
  }
  for(const groups of [null,{},[],true])assert.throws(()=>prepareEdit(s,{identify,groups}),e=>e.at==='groups');
  assert.throws(()=>prepareEdit(s,{groups:{sleeve:['hand']}}),e=>e.at==='groups.sleeve'&&/已存在/.test(e.message));
  assert.throws(()=>prepareEdit(s,{identify,groups:{limb:['badge','sleeve'],badge}}),e=>e.at==='groups.limb'&&/badge/.test(e.message));
  assert.deepEqual(s.model,before);
});

test('原有 ops 的分段编组仍在装骨后执行',()=>{
  const s=start(),ops=[{op:'group',id:'pair',members:['sleeve','hub'],splitRuns:true}];
  const {draft}=prepareEdit(s,{ops});
  assert.deepEqual(children(draft.model.source.svg.at(-1)).slice(-3),['pair','hand','pair-2']);
  const rig={...example.rig,targets:['pair']};
  assert.throws(()=>prepareEdit(s,{ops,rig}),/pair.+找不到/);
});

test('祖先旋转和非均匀镜像只换算一次，柔性格点仍在组内局部坐标',()=>{
  const model=JSON.parse(fs.readFileSync(new URL(file,import.meta.url)));
  model.source.svg.at(-1)[1].transform='translate(155 10) rotate(90) scale(.75 -1.25)';
  const {identify,groups,rig:{id,targets}}=example;
  const {command,draft}=prepareEdit(documentSession(model),{identify,groups,rig:{
    id,targets,points:[[155,10],[155,55],[161.25,92.5]]
  }});
  const matrix=command.commands.find(c=>c.op==='skin.auto').localToRoot;
  const expected=[0,.75,1.25,0,155,10];
  assert.ok(expected.every((n,i)=>Math.abs(matrix[i]-n)<1e-9));
  const normal=prepareEdit(start(),example).draft;
  assert.deepEqual(draft.model.rig.skins[0].mesh,normal.model.rig.skins[0].mesh);
});
