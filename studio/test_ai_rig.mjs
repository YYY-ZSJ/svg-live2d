import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import {documentSession} from './model.mjs';
import {createInstance,loadModel} from './web-runtime.mjs';
import {rigHelp,planRig} from './ai-rig.mjs';
import {prepareEdit} from './ai-task.mjs';
import {findItems,sampleItems} from './ai-query.mjs';
import {planEdits} from './ai-edit.mjs';

const load=type=>JSON.parse(fs.readFileSync(new URL('./examples/ai-arm.'+type+'.json',import.meta.url)));
const base=()=>documentSession(load('svgrig'));
const request=()=>load('rig').rig;
function tryRig(session,spec){
  const commands=[];
  const result=planRig(session,spec,c=>commands.push(c));
  return {result,commands,command:{op:'batch',commands}};
}

test('AI 骨链 · 原创手臂配方从零建立蒙皮和双骨目标轨，完整重开、撤销、重做和 SDK 241 帧',()=>{
  const s=base(),original=structuredClone(s.model),spec=request();
  assert.deepEqual(spec,rigHelp.example.rig);
  const {result,commands,command}=tryRig(s,spec);
  assert.deepEqual(s.model,original);
  assert.equal(commands.length,6);
  assert.equal(result.check.ok,true);
  assert.equal(result.check.samples,9);
  assert.equal(result.vertices,28);
  assert.equal(result.maxInfluences,2);
  assert.ok(Buffer.byteLength(JSON.stringify({rig:spec}))*3<Buffer.byteLength(JSON.stringify(command)));
  s.dispatch(command);
  const copy=()=>documentSession(JSON.parse(JSON.stringify(s.model)));
  const reopened=copy(),rig=reopened.model.rig;
  assert.deepEqual(rig.skins[1].weights,{arm2:1});
  assert.ok(rig.skins[0].vertexWeights.every(row=>Math.abs(Object.values(row).reduce((a,b)=>a+b,0)-1)<1e-9));
  assert.equal(reopened.model.history.cursor,1);
  const actor=createInstance(loadModel(reopened.model));
  let peak=0;
  for(let i=0;i<=240;i++){
    const result=actor.seek(i/240).modeling.ik['arm.ik'].final;
    if(i===120)assert.deepEqual(result.target,[95,85]);
    peak=Math.max(peak,Math.hypot(result.tip[0]-result.target[0],result.tip[1]-result.target[1]));
  }
  assert.ok(peak<1e-7);
  reopened.dispatch({op:'undo'});
  assert.deepEqual(reopened.model.rig,original.rig);
  assert.deepEqual(reopened.model.animation,original.animation);
  reopened.dispatch({op:'redo'});
  assert.deepEqual(reopened.model.rig,s.model.rig);
  assert.deepEqual(reopened.model.animation,s.model.animation);
});

test('AI 骨链 · 深弯定位翻面，启用原生防护后重新验收，严格失败不发出命令',()=>{
  const s=base(),spec=request();
  spec.ik[1]=[.5,35,50];
  const unguarded=tryRig(s,{...spec,guard:false}).result.check;
  assert.ok(unguarded.unresolved>0);
  assert.equal(unguarded.first.target,'sleeve');
  let emitted=0;
  assert.throws(()=>planRig(s,{...spec,strict:true,guard:false},()=>emitted++),/骨架试算未通过/);
  assert.equal(emitted,0);
  const safe=tryRig(s,{...spec,strict:true}).result.check;
  assert.equal(safe.ok,true);
  assert.ok(safe.prevented>0&&safe.correction>0);
  assert.equal(safe.unresolved,0);
  assert.equal(s.model.revision,0);
});

test('AI 骨链 · 区分目标不可达和翻面，打开拉伸后到达，不覆盖已有骨骼或控制器',()=>{
  const s=base(),spec=request();
  spec.ik[1]=[.5,175,30];
  const miss=tryRig(s,spec).result.check;
  assert.ok(!miss.ok&&miss.maxError>44&&miss.unresolved===0);
  assert.equal(miss.miss.time,.5);
  const stretched=tryRig(s,{...spec,strict:true,ik:{keys:spec.ik,stretch:true}});
  assert.equal(stretched.result.check.ok,true);
  s.dispatch(stretched.command);
  const prior=JSON.stringify(s.model);
  assert.throws(()=>tryRig(s,spec),/重复/);
  assert.throws(()=>tryRig(s,{...spec,id:'other'}),/已绑定/);
  assert.equal(JSON.stringify(s.model),prior);
});

test('AI 骨链 · 旋转嵌套组用局部包围盒，候选骨受限，已有无关骨不参与',()=>{
  const s=base(),node=s.index.get('armature');
  node[1].transform='translate(20 40) rotate(45)';
  s.dispatch({op:'skeleton.set',id:'body',value:{x:20,y:40,angle:45,length:60}});
  const spec={...request(),parent:'body',targets:[{id:'sleeve',grid:[8,2],bones:['arm1'],influences:1}],ik:true};
  const {commands,command}=tryRig(s,spec);
  assert.ok(commands[1].bounds[2]>100&&commands[1].bounds[3]<40);
  s.dispatch(command);
  const {bones,skins}=s.model.rig;
  assert.equal(bones[1].parent,'body');
  assert.equal(skins[0].mesh.vertices.length,27);
  assert.ok(skins[0].vertexWeights.every(row=>row.arm1===1));
});

test('AI 骨链 · 拒绝无效时刻、嵌套目标、重名、未知字段和不支持的网格',()=>{
  const s=base(),spec=request();
  for(const invalid of [{targets:['armature','hand']},{targets:['hand','hand']},{ik:[[2,10,20]]},
    {targets:[{id:'sleeve',grid:[80,4]}]},{points:[[0,0],[0,0]]},{influences:1},{ik:{strenth:1}}])
    assert.throws(()=>tryRig(s,{...spec,...invalid}));
  assert.equal(s.model.history.cursor,0);
});

test('AI 骨链 · 严格检查读取整批修改的最终结果，包含同批新骨骼 cue 和目标属性键',()=>{
  const s=base(),source=JSON.stringify(s.model);
  const final=request=>{
    const plan=planEdits(s,request);
    return plan.checkRig(s.preview(plan.command).model);
  };
  const ops=[{op:'property-key',id:'arm.ik.targetX',time:.5,value:175}];
  assert.throws(()=>final({rig:{...request(),strict:true},ops}),/末端最大偏差/);
  const rig={...request(),guard:false,ik:false};
  const cues=[{at:.3,bones:{arm2:{angle:165}},in:.2,out:.2}];
  const {check}=final({rig,cues});
  assert.ok(!check.ok&&check.unresolved>0&&check.samples>9);
  assert.equal(check.first.target,'sleeve');
  assert.throws(()=>final({rig:{...rig,strict:true},cues}),/待修三角形/);
  assert.ok(final({rig:{...rig,guard:true,strict:true},cues}).check.ok);
  assert.equal(JSON.stringify(s.model),source);
});

test('一份请求装父子骨并按初始父空间写局部偏移，共用时刻也能混入单独的曲线',()=>{
  const s=base(),before=structuredClone(s.model.rig);
  const request={rig:[{id:'hinge',root:[20,40],tip:[20,60],targets:['sleeve']},
    {id:'book',parent:'hinge',root:[130,45],targets:['hand']}],
    keys:{times:[0,.5,1],bones:{hinge:{dAngle:[0,30,0]},
      book:{dy:[0,-10,0],dx:[0,null,2],dAngle:[[0,0],[1,24,'smooth']]}}}};
  const plan=prepareEdit(s,request);
  assert.equal(plan.result.keys.count,10);
  assert.deepEqual(plan.times,[0,.5,1]);
  assert.deepEqual(s.model.rig,before);
  const trial=plan.draft.model;
  const table=findItems(trial,{kind:'bones',detail:'table'});
  assert.deepEqual(table.cols,['id','parent','length','x','y','angle']);
  assert.deepEqual(table.rows[1].slice(-2),[-110,-90]);
  assert.deepEqual(trial.animation.propertyTracks[1].keys,[[0,-110],[.5,-120],[1,-110]]);
  assert.deepEqual(trial.animation.propertyTracks.at(-1).keys,[[0,-90],[1,-66,'smooth']]);
  const {rows}=sampleItems(trial,{times:[0,1],bones:['book'],digits:6});
  assert.deepEqual(rows[0][1],[1,0,0,1,130,45]);
  assert.deepEqual(rows[1][1].slice(4),[130,47]);
  s.dispatch(plan.command);
  const reopened=documentSession(JSON.parse(JSON.stringify(s.model)));
  reopened.dispatch({op:'undo'});assert.deepEqual(reopened.model.rig,before);
  reopened.dispatch({op:'redo'});assert.deepEqual(reopened.model.rig,trial.rig);
});
