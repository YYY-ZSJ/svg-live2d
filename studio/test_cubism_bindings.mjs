import test from 'node:test';
import assert from 'node:assert/strict';
import {blankProject} from './project-settings.mjs';
import {documentSession} from './model.mjs';
import {readMocBindings,editorBindings} from './cubism-bindings.mjs';
import {prepareImport,exportFormat} from './interop.mjs';

const snapshot=()=>editorBindings([
  {Id:'ParamAngleX',Name:'偏航',GroupUID:'124',Min:-60,Max:60,Default:0,Keyform:[{Value:-60},{Value:0},{Value:60}]},
  {Id:'ParamEyeLOpen',Name:'左眼',Min:0,Max:1,Default:1},{Id:'ParamEyeROpen',Name:'右眼',Min:0,Max:1,Default:1}],
  [{GroupUID:'124',GroupName:'转头'}],
  [{Id:'ParamEyeROpen',Value:.8},{Id:'ParamAngleX',Value:30},{Id:'ParamEyeLOpen',Value:.4}]);

test('X03 · 原始范围驱动映射，两个来源平均为姿态书签，当前姿态默认保留，改名后反算',()=>{
  const m=blankProject('雨',100,100);
  m.rig.parameters={yaw:{min:-1,max:1,default:0,label:'水平转头'},blink:{min:0,max:1,default:0}};
  m.pose={yaw:-.2,blink:0};
  const s=documentSession(m);
  const r=prepareImport(m,'cubism-bindings',snapshot());
  assert.equal(r.report.keyValues,3);
  assert.ok(Math.abs(r.report.values.blink-.4)<1e-9);
  assert.equal(r.report.values.yaw,.5);
  s.dispatch(r.command);
  assert.deepEqual(m.rig.parameterGroups,[{id:'Group_124',label:'转头',members:['yaw']}]);
  assert.equal(m.pose.yaw,-.2);
  s.dispatch({op:'param.rename',map:{yaw:'水平'}});
  assert.equal(m.rig.parameterBookmarks[0].values['水平'],.5);
  const out=exportFormat(m,'cubism-bindings').data;
  assert.equal(out.parameters.ParamAngleX.value,-12);
  assert.deepEqual(out.parameters.ParamAngleX.keys,[-60,0,60]);
  const apply=prepareImport(m,'cubism-bindings',snapshot(),{applyPose:true});
  s.dispatch(apply.command);
  assert.equal(m.pose['水平'],.5);
  assert.equal(m.rig.parameterBookmarks[1].id,'cubismPose_2');
  s.dispatch({op:'undo'});assert.equal(m.pose['水平'],-.2);
});

test('X03 · 宿主读取器负责解码，复制数组后释放，失败同样释放',async()=>{
  const file=new Blob(['fixture']),keys=new Float32Array([-1,0,1]);
  const values=new Float32Array([.25]),model={parameters:{ids:['Wind'],minimumValues:[-1],maximumValues:[1],
    defaultValues:[0],values,keyValues:[keys],repeats:[1],types:[0]},parts:{ids:['pendant']}};
  let closed=0;
  const host=async buffer=>{
    assert.equal(new TextDecoder().decode(buffer),'fixture');
    return {model,close(){keys.fill(0);values.fill(0);closed++;}};
  };
  const result=await readMocBindings(file,host);
  assert.equal(result.parameters.Wind.value,.25);
  assert.deepEqual(result.parameters.Wind.keys,[-1,0,1]);
  assert.equal(result.display.Parts[0].Id,'pendant');
  const s=documentSession(blankProject('铃',120,120));
  s.dispatch(prepareImport(s.model,'cubism-bindings',result,{applyPose:true}).command);
  assert.equal(s.model.rig.parameters.Wind.repeat,true);
  assert.equal(s.model.pose.Wind,.25);
  model.parameters.maximumValues[0]=-1;
  await assert.rejects(readMocBindings(file,host),/范围/);
  assert.equal(closed,2);
  await assert.rejects(readMocBindings(file),/读取器/);
});
