import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {documentSession} from './model.mjs';
import {expressionLesson} from './example-expression.mjs';
import {findItems} from './ai-query.mjs';
import {prepareEdit} from './ai-task.mjs';

const lesson=()=>documentSession(expressionLesson(undefined,{gold:true}));
const pair=['lid0','lid1'];
const change={ids:pair,parameter:'blink',keys:[[1,{move:[0,2]}]]};
const get=(model,id)=>model.rig.forms.find(f=>f.id===id);

test('按单轴参数值只取相关键，分页保留另一眼的支点，拒绝把二维格点当单轴',()=>{
  const {model}=lesson();
  const request={forms:pair,at:1,limit:1};
  const first=findItems(model,request),second=findItems(model,{...request,cursor:first.next});
  assert.equal(first.total,2);
  assert.equal(second.next,undefined);
  assert.deepEqual(first.forms[0].keys,[[1,{visible:true}]]);
  assert.deepEqual(second.forms[0].pivot,[261,194]);
  assert.equal(findItems(model,{forms:pair,at:.25}).total,0);
  for(const query of [{forms:'headXY'},{forms:pair,at:[]},{forms:[]},{forms:pair,limit:0},{forms:'missing'}])
    assert.throws(()=>findItems(model,query));
});

test('只改两只眼的手工格点，保留同键可见性与其他姿态，一次撤回一起重做',()=>{
  const s=lesson(),old=structuredClone(s.model.rig);
  const trial=prepareEdit(s,{forms:[change]});
  assert.deepEqual(trial.result.forms,{count:2,keys:2});
  assert.deepEqual(s.model.rig,old);
  s.dispatch(trial.command);
  for(const id of pair){
    const f=get(s.model,id),before=get({rig:old},id);
    assert.deepEqual(f.keys[0],before.keys[0]);
    assert.deepEqual(f.keys[1].value,{visible:true,move:[0,2]});
    assert.deepEqual(f.pivot,before.pivot);
  }
  const reopened=documentSession(structuredClone(s.model));
  reopened.dispatch({op:'undo'});
  assert.deepEqual(reopened.model.rig,old);
  reopened.dispatch({op:'redo'});
  assert.deepEqual(reopened.model.rig,s.model.rig);
});

test('示例的四个单轴替换与逐条 form.set 命令产生相同绑定、原画和历史',()=>{
  const request=JSON.parse(readFileSync(new URL('examples/amber-eyes.json',import.meta.url)));
  const s=lesson(),control=lesson(),{forms,...rest}=request;
  const ops=forms.flatMap(({ids,parameter,keys})=>ids.map(id=>{
    const form=get(control.model,id),axis={parameter,keys:keys.map(([x])=>x)};
    return {op:'form.set',value:{...form,axes:[axis],keys:keys.map(([x,value])=>({at:[x],value}))}};
  }));
  s.dispatch(prepareEdit(s,request).command);
  control.dispatch(prepareEdit(control,{...rest,ops:[...ops,...rest.ops]}).command);
  assert.deepEqual(s.model,control.model);
  assert.equal(s.model.rig.gazes.length,2);
  assert.equal(s.model.rig.eyes.length,4);
  s.dispatch({op:'undo'});
  assert.deepEqual(s.model.rig,lesson().model.rig);
  assert.equal(s.index.has('white0'),false);
});

test('参数名、范围、锁定、重复和缺失检查整批生效，拒绝覆盖位移或手误创建键',()=>{
  const s=lesson(),base=structuredClone(s.model),apply=forms=>prepareEdit(s,{forms});
  for(const patch of [{ids:[]},{ids:['lid0','lid0']},{ids:'headXY'},{parameter:'joy'},{reset:1},
    {keys:[[1,{vertices:1}]]},{keys:[[.3,{}]]},{keys:[]},{keys:[[1,{}],[0,{}]]},
    {keys:[[1,{scale:[2]}]]},{reset:true,keys:[[0,{}],[2,{}]]}])
    assert.throws(()=>apply([{...change,...patch}]));
  assert.throws(()=>apply([change,change]),{at:'forms[1]'});
  assert.throws(()=>apply([{...change,keys:[[0,{}],[0,{}]]}]),{at:'forms[0].keys[1]'});
  assert.deepEqual(s.model,base);
  for(const patch of [{locked:true},{generated:true},{value:{offsets:[[1,1]]}}]){
    const work=lesson();
    Object.assign(get(work.model,'lid1').keys[0],patch);
    assert.throws(()=>prepareEdit(work,{forms:[{...change,reset:true}]}),/不支持覆盖/);
  }
});
