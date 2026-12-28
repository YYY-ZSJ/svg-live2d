import test from 'node:test';
import assert from 'node:assert/strict';
import {blankProject} from './project-settings.mjs';
import {regularCage} from './keyforms.mjs';
import {documentSession} from './model.mjs';
import {prepareEdit} from './ai-task.mjs';
import {captureLibrary} from './binding-template.mjs';
import {templateMeasure} from './ai-transfer-source.mjs';
import {loadModel,createInstance} from './web-runtime.mjs';
import {strike} from './example-strike.mjs';

function wings(){
  const m=blankProject('双翅镜像',200,108);
  m.animation.duration=1;m.animation.loop=false;
  for(const [id,x]of [['left',10],['right',120]])
    m.source.svg.push(['rect',{id,x,y:35,width:70,height:18,fill:'#208799'}]);
  const mesh=regularCage(10,35,70,18,2,1);
  m.rig.parameters={tilt:{min:-1,max:1,default:0}};m.pose={tilt:0};
  m.rig.bones=[{id:'wing',x:10,y:44,length:70,angle:0,drivers:{angle:[{parameter:'tilt',gain:18}]}}];
  m.rig.skins=[{id:'leaf',target:'left',mesh,weights:{wing:1}}];
  m.rig.forms=[{id:'curl',target:'left',axes:[{parameter:'tilt',keys:[-1,0,1]}],
    keys:[{at:[1],value:{offsets:mesh.vertices.map(([x])=>[x*.01,-.1])}}]}];
  m.animation.tracks.tilt=[[0,0],[.5,1],[1,0]];
  return documentSession(m);
}

const spec={parts:{left:'right'},bones:{wing:'wing2'},parameters:{tilt:'tilt2'},create:true,mirror:true,play:true};

test('AI 模板 · 同工程镜像创建控制、关键形、骨和蒙皮，既有控制保持原样',()=>{
  const s=wings(),old=structuredClone(s.model);
  const {result,draft}=prepareEdit(s,{transfer:{...spec,motion:'main'}});
  const report=result.transfer,{rig}=draft.model;
  assert.deepEqual(s.model,old);
  assert.deepEqual([report.newBones,report.newParameters,report.forms],[1,1,1]);
  assert.deepEqual(rig.bones[0],old.rig.bones[0]);assert.deepEqual(rig.forms[0],old.rig.forms[0]);
  assert.equal(rig.bones[1].x,190);
  assert.deepEqual(rig.forms[1].keys[0].value.offsets[0],[-.1,-.1]);
  assert.equal(rig.forms[1].axes[0].parameter,'tilt2');
  const actor=createInstance(loadModel(draft.model));
  for(let i=0;i<=120;i++){
    const {wing:a,wing2:b}=actor.seek(i/120).modeling.bones;
    assert.ok(Math.abs(a[0]+b[0])+Math.abs(a[1]-b[1])<1e-9);
    assert.equal(a[4]+b[4],200);
  }
  actor.dispose();
});

test('AI 模板 · 导出的库与选区原稿一致，参数不足时先报告，可只导入模板',()=>{
  const s=wings(),selection={skins:['leaf'],forms:['curl'],bones:['wing'],master:true};
  const library=captureLibrary(s.model,selection,templateMeasure(s));
  const prior=structuredClone(library);
  const stored=prepareEdit(s,{transfer:{...spec,from:library,play:false}});
  assert.equal(stored.result.transfer.clips,1);assert.equal(stored.result.transfer.storedOnly,true);
  assert.equal(stored.draft.model.animation.layers?.length??0,0);
  assert.deepEqual(library,prior);
  const a=prepareEdit(s,{transfer:{...spec,from:library}}),b=prepareEdit(s,{transfer:{...spec,motion:'main'}});
  assert.deepEqual(a.command,b.command);
  assert.throws(()=>prepareEdit(s,{transfer:{...spec,from:library,create:false}}),/缺少/);
  const forms=captureLibrary(s.model,{forms:['curl']},templateMeasure(s));
  s.dispatch({op:'skin.set',value:{id:'right-grid',target:'right',mesh:regularCage(120,35,70,18,4,2),weights:{wing:1}}});
  const form=prepareEdit(s,{transfer:{from:forms,parts:{left:'right'},mirror:true}});
  assert.equal(form.result.transfer.forms,1);
  assert.equal(form.draft.model.rig.forms.at(-1).keys[0].value.offsets.length,15);
});

test('AI 模板 · 只取动作时保留主轴上的材质、事件和绘序，不覆盖已有片段',()=>{
  const a=strike(),b=strike();
  b.animation={duration:1,loop:false,tracks:{}};
  const s=documentSession(b),request={transfer:{from:a,motion:'main',play:true}};
  const {command,draft}=prepareEdit(s,request);
  const [clip]=draft.model.animation.clips;
  assert.equal(clip.propertyTracks.length,a.animation.propertyTracks.length);
  assert.deepEqual(clip.materials,a.animation.materials);assert.deepEqual(clip.events,a.animation.events);
  s.dispatch(command);
  const updated=structuredClone(s.model);
  assert.throws(()=>prepareEdit(s,request),/已存在/);
  assert.deepEqual(s.model,updated);
});

test('AI 迁移 · 只检目标与复核全稿，长片段不降采样',()=>{
  const s=wings(),request={transfer:{...spec,motion:'main'}};
  const run=extra=>prepareEdit(s,{transfer:{...request.transfer,...extra}}).result.transfer.check;
  assert.equal(run({}).meshes,1);assert.equal(run({whole:true}).meshes,2);
  s.model.animation.duration=20;
  assert.throws(()=>run({}),e=>e.at==='transfer.check'&&e.hint.includes('transfer.check.from'));
  const local=run({check:{from:0,to:1,fps:120}});
  assert.ok(local.samples>=121);
});
