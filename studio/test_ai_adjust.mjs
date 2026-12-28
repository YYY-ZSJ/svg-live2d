import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {aiGuide} from './ai-guide.mjs';
import {documentSession} from './model.mjs';
import {editorAI} from './ai-editor.mjs';
import {findItems,sampleItems} from './ai-query.mjs';
import {prepareEdit} from './ai-task.mjs';

const read=name=>JSON.parse(readFileSync(new URL('./examples/'+name,import.meta.url)));
const actor=()=>read('ai-latch.svgrig.json');
const targets={kind:'constraints',ids:['drag.fold','drag.end']};

test('只取需要的数值列，保留请求顺序和未找到项，不回传整件原画或权重',()=>{
  const model=actor();
  const query={...targets,ids:['drag.end','missing','drag.fold'],select:['space','damping'],detail:'table'};
  const result=findItems(model,query);
  assert.deepEqual(result,{revision:0,total:2,missing:['missing'],cols:['id','space'],
    common:{damping:.57},rows:[['drag.end','bone'],['drag.fold','parent']]});
  const sliders={kind:'sliders',ids:['dial']};
  const range=findItems(model,sliders).items[0].range;
  assert.deepEqual(range,[.4991,.5041]);
  range[0]=0;
  assert.notEqual(model.rig.sliders[0].range[0],0);
  const sleeve=read('sewn-elbow/start.svgrig.json');
  const skin=findItems(sleeve,{kind:'skins',ids:['upper']}).items[0];
  assert.deepEqual(skin,{id:'upper',target:'upper',render:'path'});
  for(const extra of [{q:'drag'},{ids:[]},{ids:['limit','limit']},{select:[]},{select:['dampin']},{select:['__proto__']}])
    assert.throws(()=>findItems(model,{...targets,...extra}));
  assert.throws(()=>findItems(sleeve,{kind:'skins',ids:['upper'],select:['vertexWeights']}),/vertexWeights/);
});

test('短入口配方可直接试算，在同一笔历史内调整两条约束，保持各自的力与所有时间键',async()=>{
  const art=actor(),session=documentSession(art),{query,example}=await aiGuide('adjust');
  const before=structuredClone(art);
  let draft;
  const editor=editorAI({session:()=>session,draft:()=>draft,display:(_cmd,state)=>{draft=state.model;},
    dispatch:cmd=>{draft=null;session.dispatch(cmd);},restore:()=>{draft=null;}});
  const where={times:[.512,.56,.72],bones:['end'],digits:6};
  const baseline=editor.sample(where);
  assert.equal(editor.find(query).common.damping,.57);
  assert.equal(editor.preview(example).commands,2);
  assert.equal(editor.find(query,true).common.damping,.65);
  assert.equal(editor.find(query).common.damping,.57);
  const preview=editor.sample(where,true);
  assert.notDeepEqual(preview.rows,baseline.rows);
  editor.discard();
  assert.deepEqual(session.model,before);
  await editor.apply(example);
  const saved=documentSession(JSON.parse(JSON.stringify(session.model)));
  const expected=structuredClone(before.rig);
  for(const item of expected.constraints.slice(1))item.damping=.65;
  assert.deepEqual(saved.model.rig,expected);
  assert.deepEqual(saved.model.animation,before.animation);
  assert.deepEqual(sampleItems(saved.model,where).rows,preview.rows);
  assert.throws(()=>prepareEdit(saved,example),/版本/);
  saved.dispatch({op:'undo'});
  assert.deepEqual(saved.model.rig,before.rig);
  saved.dispatch({op:'redo'});
  assert.deepEqual(saved.model.rig,expected);
});

test('同批按组微调，丢字段、重复选中、越界和拼错字段整批拒绝并定位',()=>{
  const session=documentSession(actor()),before=structuredClone(session.model);
  const first={...targets,set:{damping:.7}};
  const second={kind:'bones',ids:['fold'],set:{length:44}};
  const result=prepareEdit(session,{adjust:[first,second]});
  assert.equal(result.command.commands.length,3);
  assert.equal(result.draft.model.rig.bones[1].length,44);
  for(const group of [first,{...second,ids:['lost']},{...second,set:{}},{...second,set:{id:5}},
     {...second,set:{x:true}},{...second,set:{angle:NaN}},{...second,set:{unknown:2}},
     {...second,set:{length:-3}},{...second,set:{parent:'lost'}},
     {kind:'sliders',ids:['dial'],set:{range:[0,1]}}]){
    assert.throws(()=>prepareEdit(session,{adjust:[first,group]}),error=>error.at?.startsWith('adjust[1]'));
    assert.deepEqual(session.model,before);
  }
  assert.throws(()=>prepareEdit(session,{adjust:[]}),/一组/);
});
