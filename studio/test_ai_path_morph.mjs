import test from 'node:test';
import assert from 'node:assert/strict';
import {blankProject} from './project-settings.mjs';
import {documentSession} from './model.mjs';
import {prepareEdit} from './ai-task.mjs';
import {findItems} from './ai-query.mjs';
import {lidProgress} from './eyelids.mjs';

function drawing(){
  const model=blankProject('镜像线稿',160,80);
  const d='m5 30 h20 q4 0 6 3 t7 4z';
  model.source.svg.push(['path',{id:'lashL',d}],['path',{id:'lashR',transform:'translate(160 0) scale(-1 1)',d}],
    ['path',{id:'end',d:'M5 30L24 31Q30 32 32 32 Q34 32 39 32Z',display:'none'}]);
  model.rig.parameters={blink:{min:0,max:1,default:0},turn:{min:-20,max:30,default:5}};
  model.pose={blink:0,turn:5};
  return documentSession(model);
}

const ids=['lashL','lashR'],morph={to:{id:'end'},parameter:'blink',at:[.2,.6,1],ease:'upperLid'};
const request={revision:0,paint:[{ids,morph}]};
const pointRows=(model,pose)=>findItems(model,{ids,points:{space:'svg',pose,indices:[0,1,2,3,4,5]}}).items.map(r=>r.points);

test('同一局部目标同时驱动左右镜像，规范化相对段和反射柄，试算撤销重开',()=>{
  const s=drawing(),before=structuredClone(s.model);
  const {draft,command}=prepareEdit(s,request);
  assert.deepEqual(s.model,before);
  s.dispatch(command);
  const saved=documentSession(JSON.parse(JSON.stringify(s.model)));
  assert.deepEqual(saved.model.rig,draft.model.rig);
  const a=pointRows(before,{blink:0});
  for(const t of [0,.2,.6,1]){
    const actual=pointRows(saved.model,{blink:t});
    for(const [i,p] of actual[0].entries()){
      const [segment,role,x,y]=p.slice(1);
      assert.ok(Math.abs(x+actual[1][i][3]-160)<1e-5);
      assert.equal(y,actual[1][i][4]);
      const goal={'0:end':[5,30],'1:end':[24,31],'2:q':[30,32],'2:end':[32,32],'3:q':[34,32],'3:end':[39,32]}[segment+':'+role];
      const k=lidProgress(t).upperProgress;
      for(const j of [0,1])assert.ok(Math.abs(p[3+j]-(a[0][i][3+j]*(1-k)+goal[j]*k))<1e-5);
    }
  }
  saved.dispatch({op:'undo'});assert.deepEqual(saved.model.rig,before.rig);
  saved.dispatch({op:'redo'});assert.deepEqual(saved.model.rig,draft.model.rig);
  assert.throws(()=>prepareEdit(saved,{...request,revision:saved.model.revision}),/已有绑定/);
});

test('先改稿再按负向非零默认值打键，圆弧只动端点，支持显式位移精度',()=>{
  const s=drawing(),line='M0 0 A5 6 30 1 0 8 8';
  const arc={parameter:'turn',at:[0,-20],to:'M0 0A5 6 30 1 0 9 13',ease:'lowerLid',digits:3};
  const paint=[{id:'lashL',attrs:{d:line}},{id:'lashL',morph:arc}];
  const {draft}=prepareEdit(s,{revision:0,paint});
  const [form]=draft.model.rig.outlines;
  assert.deepEqual(form.axes,[{parameter:'turn',keys:[-20,0,5]}]);
  assert.deepEqual(form.refs,[[1,'end']]);
  assert.deepEqual(form.keys[0].value.offsets,[[1,5]]);
  assert.deepEqual(form.keys[1].value.offsets,[[.037,.185]]);
  arc.to='M0 0A5 6 30 0 0 9 13';
  assert.throws(()=>prepareEdit(s,{revision:0,paint}),e=>e.at==='paint[1].morph.lashL'&&/圆弧/.test(e.message));
});

test('反向回头、漂移的点序和目标缺失均不部分写入',()=>{
  const s=drawing(),before=structuredClone(s.model);
  for(const fields of [{to:'M0 1L3 4'},{to:{id:'none'}},{ease:'other'},{digits:-1},{parameter:'missing'},
    {at:[0,.1]},{at:[1,.2]},{at:null},{at:[]},{at:2},{at:[NaN,.4]},{at:[.3,.3]},{to:{id:'lashL'}}])
    assert.throws(()=>prepareEdit(s,{revision:0,paint:[{ids,morph:{...morph,...fields}}]}));
  assert.throws(()=>prepareEdit(s,{paint:request.paint}),/revision/);
  assert.throws(()=>prepareEdit(s,{revision:0,paint:[{ids,morph,attrs:{fill:'red'}}]}),/单独/);
  assert.throws(()=>prepareEdit(s,{revision:0,paint:[{ids:['lashL','end'],morph}]}),{at:'paint[0].morph.end'});
  assert.deepEqual(s.model,before);
});

test('成组新建显隐只增加指定目标，禁止隐式覆盖、混写和未指定支点的缩放',()=>{
  const s=drawing(),before=structuredClone(s.model);
  const group={targets:ids,parameter:'blink',keys:[[0,{opacity:1}],[.4,{opacity:0}]]};
  const {draft,command}=prepareEdit(s,{...request,forms:[group]});
  assert.deepEqual(draft.model.rig.forms.map(f=>f.id),['blink-lashL','blink-lashR']);
  for(const change of [{targets:['lashL','lashL']},{ids:['lashL']},{reset:true},{targets:['absent']},
    {keys:[[1,{scale:[1,2]}]]},{parameter:'none'}])
    assert.throws(()=>prepareEdit(s,{forms:[{...group,...change}]}));
  assert.deepEqual(s.model,before);
  s.dispatch(command);
  assert.throws(()=>prepareEdit(s,{forms:[group]}),/已有绑定/);
  s.dispatch({op:'undo'});assert.deepEqual(s.model.rig,before.rig);
});
