import test from 'node:test';
import assert from 'node:assert/strict';
import {documentSession} from './model.mjs';
import {blankProject} from './project-settings.mjs';
import {prepareEdit} from './ai-task.mjs';
import {findItems} from './ai-query.mjs';
import {outlineFields} from './ai-outline-fields.mjs';

const ids=['colour','line'];
function drawing(){
  const model=blankProject('额发',180,140);
  const d='M0 0H25 Q29 6 30 10t4 13z';
  model.source.svg.push(['g',{id:'bangs',transform:'matrix(-2 1 .5 3 100 20)'},
    ['path',{id:ids[0],d}],['path',{id:ids[1],d,transform:'translate(7 1) scale(.75 1)'}]]);
  model.rig.parameters.tilt={min:-25,max:30,default:5};
  model.rig.parameters.blink={min:0,max:1,default:0};
  model.pose={tilt:5,blink:0};
  return model;
}
function points(model,pose){
  return findItems(model,{ids,points:{space:'svg',indices:[0,1,2,3,4,5],pose}}).items.map(r=>r.points);
}

test('组合脚本按画布坐标推两层，保留反射柄、非零中位、单侧轴和原稿',()=>{
  const session=documentSession(drawing()),before=structuredClone(session.model);
  const tilt=(x,y,k,id,i,kind)=>kind==='handle'?[k*(x/10+i),y/10]:[0,0];
  const blink=(x,y,k,id)=>id==='line'?[k,4*k]:[0,0];
  const ops=outlineFields(session.model,ids,{tilt,blink});
  const {draft,command}=prepareEdit(session,{revision:0,ops});
  assert.equal(ops.length,3);
  assert.deepEqual(ops[0].value.axes,[{parameter:'tilt',keys:[-25,5,30]}]);
  assert.deepEqual(ops[0].value.refs,[[2,'q'],[3,'q']]);
  assert.deepEqual(ops[2].value.axes,[{parameter:'blink',keys:[0,1]}]);
  assert.deepEqual(session.model,before);
  session.dispatch(command);
  const reopened=documentSession(JSON.parse(JSON.stringify(draft.model)));
  for(const [p,side] of [[-25,-1],[5,0],[30,1]]){
    const actual=points(reopened.model,{tilt:p,blink:1});
    for(const [i,group] of points(before).entries())for(const [j,row] of group.entries()){
      const [index,,role,x,y]=row;
      const [dx,dy]=side?tilt(x,y,side,ids[i],index,role==='end'?'point':'handle'):[0,0];
      const [u,v]=actual[i][j].slice(3);
      assert.ok(Math.hypot(u-x-dx-i,v-y-dy-4*i)<1e-5,JSON.stringify([i,row,u,v]));
    }
  }
  assert.throws(()=>outlineFields(reopened.model,ids,{tilt}),/已有绑定/);
  reopened.dispatch({op:'undo'});
  assert.deepEqual(reopened.model.rig,before.rig);
  assert.deepEqual(reopened.model.source,before.source);
  reopened.dispatch({op:'redo'});
  assert.deepEqual(reopened.model.rig,session.model.rig);
});

test('同批先建双向轴，允许显式精度并跳过圆整后为零的点',()=>{
  const model=drawing(),f=(x,y,k,id,i)=>[i===0?3*k:.000001,0];
  const ops=outlineFields(model,['line'],{sway:f},{digits:4});
  ops.unshift({op:'param.set',id:'sway',value:{min:-1,max:1,default:0}});
  const {draft}=prepareEdit(documentSession(model),{ops,revision:0});
  const [form]=draft.model.rig.outlines;
  assert.deepEqual(form.refs,[[0,'end']]);
  assert.equal(form.keys.length,2);
  assert.equal(ops[1].value.keys[0].at[0],-1);
});

test('空选、别名复用、隐藏、非有限数和无效函数都在写回前拒绝',()=>{
  const m=drawing(),shift={tilt:()=>[2,1]};
  assert.throws(()=>outlineFields(m,[],shift),/列表/);
  assert.throws(()=>outlineFields(m,['line','line'],shift),/重复/);
  assert.throws(()=>outlineFields(m,ids,{tilt:'dx'}),/函数/);
  assert.throws(()=>outlineFields(m,ids,{tilt:()=>[NaN,2]}),/tilt-colour 点 0/);
  assert.throws(()=>outlineFields(m,ids,{tilt:()=>[0,0]}),/没有轮廓/);
  assert.throws(()=>outlineFields(m,['missing'],shift),e=>e.at==='outlineFields.missing');
  assert.throws(()=>outlineFields(m,ids,shift,{digits:-1}),/digits/);
  m.source.svg.push(['use',{href:'#bangs'}]);
  assert.throws(()=>outlineFields(m,ids,shift),/复用/);
  m.source.svg.pop();
  m.source.svg[2][1].display='none';
  assert.throws(()=>outlineFields(m,ids,shift),/隐藏/);
});
