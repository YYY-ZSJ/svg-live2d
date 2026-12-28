import assert from 'node:assert/strict';
import test from 'node:test';
import {garb} from './example-garb.mjs';
import {blankProject} from './project-settings.mjs';
import {documentSession,indexTree} from './model.mjs';
import {prepareEdit} from './ai-task.mjs';
import {findItems} from './ai-query.mjs';
import {editorAI} from './ai-editor.mjs';
import {runAI} from './ai-cli.mjs';
import {evaluateFrames} from './capture-timeline.mjs';
import {createInstance,loadModel} from './web-runtime.mjs';

const times=[0,.25,.5,.75,1],slots=['armor','weapon','trail','mantle'];
const wear=(model,ids)=>findItems(model,{wear:ids,times,slots});
const request=ids=>({ops:[{op:'outfit.use',ids}],times});
const stored=model=>documentSession(JSON.parse(JSON.stringify(model)));

test('试穿 · 中文名和基础槽选项可查，当前穿搭不是默认槽，试算不改来源',async()=>{
  const model=garb(),before=structuredClone(model);
  const help=await runAI(['help','--find','换装试穿']);
  assert.deepEqual(help.wear.query.wear,['frost','jade']);
  const [jade]=findItems(model,{q:'翠羽'}).items;
  assert.equal(jade.id,'jade');assert.equal(jade.slots,'armor');assert.equal(jade.exclusive,'sleeve');
  const [slot]=findItems(model,{q:'steel',kind:'slots',detail:true}).items;
  assert.equal(slot.choices,'steel jade scarlet');
  const current=wear(model,true),trial=wear(model,['frost','jade']);
  assert.deepEqual(current.requested,['crimson','jade']);
  assert.deepEqual(current.active.pendulums,['wind']);
  assert.deepEqual(current.rows[0],[0,'armor','steel','jade','jade','jade-mail']);
  assert.deepEqual(trial.rows[1],[0,'weapon','gold','ice','frost','moon']);
  assert.deepEqual(trial.inactive.bones,['cloth1','cloth2','cloth3']);
  assert.deepEqual(trial.inactive.pendulums,['wind']);
  assert.deepEqual(trial.rows[10],[.5,'trail','arc5','arc5',null,'arc5']);
  assert.deepEqual(wear(model,[]).rows[0],[0,'armor','steel','steel',null,'sleeve']);
  assert.deepEqual(model,before);
});

function confirm(model,ids,actor){
  const preview=wear(model,ids);
  actor.wear(ids);
  const plan=actor.previewWear();
  assert.deepEqual(preview.stack,plan.stack);
  for(const [kind,active] of [['bones',plan.activeBones],['constraints',plan.activeConstraints],['pendulums',plan.activePendulums]])
    assert.deepEqual(preview.active[kind]??[],active);
  for(const [i,time] of times.entries()){
    const {modeling}=actor.seek(time);
    assert.deepEqual(modeling.activeBones.toSorted(),preview.active.bones.toSorted());
    for(const [j,slot] of slots.entries()){
      const {base,choice,outfit}=modeling.slotDetails[slot];
      const target=choice===null?null:model.rig.slots.find(s=>s.id===slot).choices[choice];
      assert.deepEqual(preview.rows[i*slots.length+j],[time,slot,base,choice,outfit,target]);
    }
  }
}

test('试穿 · 同槽按基础项覆盖、依赖、原始隐藏和切回，逐时刻与 Web 实例一致',()=>{
  const model=garb(),s=documentSession(model);
  s.dispatch({op:'outfit.set',value:{id:'insignia',requires:['frost'],matchBase:true,choices:{armor:{steel:'jade'}}}});
  s.dispatch({op:'property-set',id:'hide',value:{kind:'slot',target:'armor',channel:'attachment',
    keys:[[0,'steel'],[.25,null],[.5,'steel'],[.75,'scarlet']]}});
  const forward=['scarlet','insignia'],backward=forward.toReversed(),view=wear(model,forward);
  assert.deepEqual(view.stack,['scarlet','frost','insignia']);
  assert.deepEqual(view.required,['frost']);
  assert.deepEqual(view.overlappingSlots,{armor:['scarlet','insignia']});
  assert.equal(view.rows[0][4],'insignia');
  assert.equal(wear(model,backward).rows[0][4],'scarlet');
  assert.deepEqual(view.rows[4],[.25,'armor',null,null,null,null]);
  const actor=createInstance(loadModel(model),{physicsClock:'timeline'});
  try{
    for(const ids of [forward,backward,[],['frost'],['frost','jade'],['crimson','frost','scarlet'],forward,forward])
      confirm(model,ids,actor);
  }finally{actor.dispose();}
  const scope={slots:new Set(slots)};
  const [frame]=evaluateFrames(model,[{time:0}],scope);
  assert.ok(!Object.hasOwn(frame,'slotDetails'));
  assert.equal(frame.slots.armor,'jade');
});

test('试穿 · 空衣橱、空穿戴和无槽查询，互斥、重名和错误时间均拒绝，长清单标记截断',()=>{
  const model=garb(),empty=blankProject('empty',90,90);
  assert.deepEqual(findItems(empty,{wear:true}),{revision:0,requested:[],stack:[],active:{},inactive:{}});
  assert.equal(findItems(model,{wear:[],slots:[]}).rows,undefined);
  for(const ids of [['jade','scarlet'],['frost','frost'],['lost'],false,'jade'])
    assert.throws(()=>findItems(model,{wear:ids}),/套装|wear/);
  for(const bad of [{slots:['?']},{slots:['armor','armor']},{times:[]},{times:[-.1]},{times:Array(25).fill(.5)},{kind:'slots'}])
    assert.throws(()=>findItems(model,{wear:true,...bad}),/未识别|槽位|times/);
  for(let i=0;i<19;i++){
    const id='p'+i;
    empty.source.svg.push(['g',{id}]);
    (empty.rig.slots??=[]).push({id,active:'on',choices:{on:id}});
  }
  empty.rig.bones=Array.from({length:19},(_,i)=>({id:'bone'+i,x:1,y:1,length:4,angle:0}));
  empty.rig.outfits=[{id:'tassel',choices:{},bones:['bone18']}];
  documentSession(empty);
  const withBones=findItems(empty,{wear:['tassel'],slots:[]});
  assert.equal(withBones.active.bones[0],'bone18');
  assert.equal(withBones.omitted['active.bones'],3);
  const first=findItems(empty,{wear:true});
  assert.equal(first.rows.length,16);assert.equal(first.omitted.slots,3);
  assert.deepEqual(findItems(empty,{wear:true,slots:['p18']}).rows,[[0,'p18','on','on',null,'p18']]);
});

test('试穿 · 原生草案和正式版分开查询，换色后撤销重做、重开、切回翠羽不污染原画',async()=>{
  const source=garb(),s=documentSession(source);
  let draft;
  const editor=editorAI({session:()=>s,draft:()=>draft,display:(_,d)=>draft=d.model,
    restore:()=>draft=null,dispatch:command=>s.dispatch(command)});
  const stack=['frost','scarlet'],setup=request(stack);
  editor.preview(setup);
  assert.deepEqual(editor.find({wear:true}).requested,['crimson','jade']);
  assert.deepEqual(editor.find({wear:true},true).requested,stack);
  editor.discard();
  const snapshot=structuredClone(source.source.svg);
  await editor.apply(setup);
  const edit={revision:s.model.revision,...{"identify":[{"parent":"fire-silk","at":[1],"tag":"path","id":"violet"},{"parent":"fire-silk","at":[2],"tag":"path","id":"shade"},{"parent":"fire-silk","at":[8],"tag":"path","id":"cord"}],"paint":[{"ids":["violet","cord"],"attrs":{"fill":"#9651c2"}},{"id":"shade","attrs":{"fill":"#593475"}}]}};
  const task=prepareEdit(s,edit);
  assert.deepEqual(source.source.svg,snapshot);
  s.dispatch(task.command);
  const after=stored(s.model),lookup=id=>indexTree(after.model.source.svg).get(id);
  assert.equal(lookup('violet')[1].fill,'#9651c2');
  after.dispatch({op:'undo'});
  assert.deepEqual(after.model.source.svg,snapshot);
  after.dispatch({op:'redo'});
  assert.equal(lookup('shade')[1].fill,'#593475');
  after.dispatch(prepareEdit(after,request(['frost','jade'])).command);
  const before=indexTree(snapshot);
  for(const id of ['jade-mail','sleeve','moon'])assert.deepEqual(lookup(id),before.get(id));
  assert.equal(wear(after.model,true).rows[0].at(-1),'jade-mail');
  assert.equal(wear(after.model,true).rows[1].at(-1),'moon');
});
