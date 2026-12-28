import assert from 'node:assert/strict';
import test from 'node:test';
import {blankProject} from './project-settings.mjs';
import {documentSession} from './model.mjs';
import {prepareImport,exportFormat} from './interop.mjs';
import {collectCubism,jsonPath,readModelFolder,readExchangeZip} from './cubism-files.mjs';
import {exportAssets} from './cubism-assets.mjs';
import {createInstance,loadModel} from './web-runtime.mjs';

const manifest={Version:3,FileReferences:{
  DisplayInfo:'sample.cdi3.json',Moc:'sample.moc3',Textures:['textures/a.png'],Pose:'sample.pose3.json',
  Motions:{Idle:[{File:'./clips/look.motion3.json',FadeInTime:.1,FadeOutTime:.35,Sound:'line.wav'}],
    '快 动作':[{File:'clips/look.motion3.json'}, {File:'absent.motion3.json'},{File:'../escape.motion3.json'}]},
  Expressions:[{Name:'开口',File:'smile.exp3.json'},{Name:'开口',File:'smile.exp3.json'}]},
  Groups:[{Target:'Parameter',Name:'LipSync',Ids:['ParamMouthOpenY']}]};
const display={Version:3,Parameters:[
  {Id:'ParamAngleX',Name:'水平角',GroupId:'Head'},{Id:'ParamMouthOpenY',Name:'嘴',GroupId:'Mouth'},
  {Id:'ParamCustom',Name:'小星星',GroupId:'Head'},{Id:'NoRange',Name:'未绑定',GroupId:'Head'}],
  ParameterGroups:[{Id:'Head',Name:'头',GroupId:''},{Id:'Mouth',Name:'嘴部',GroupId:'Head'}],Parts:[]};
const files={'sample.cdi3.json':display,
  'clips/look.motion3.json':{Version:3,Meta:{Duration:1,FadeInTime:.2,FadeOutTime:.4},Curves:[
    {Target:'Parameter',Id:'ParamAngleX',Segments:[0,-30,0,1,30]},
    {Target:'Parameter',Id:'ParamCustom',Segments:[0,1,0,1,2]},
    {Target:'Model',Id:'LipSync',Segments:[0,0,0,1,.6]}]},
  'smile.exp3.json':{Type:'Live2D Expression',Parameters:[{Id:'ParamMouthOpenY',Value:.65,Blend:'Add'}]}};
const options={parameters:{ParamCustom:{min:0,max:2,default:1}}};
function start(){
  const project=blankProject('风铃',100,100);
  project.rig.parameters={yaw:{min:-1,max:1,default:0,label:'左右'},open:{min:0,max:1,default:0}};
  project.pose={yaw:0,open:0};
  return documentSession(project);
}
async function input(){
  const reads=[];
  const data=await collectCubism(manifest,name=>{
    reads.push(name);
    if(!Object.hasOwn(files,name))throw Error('丢失');
    return JSON.stringify(files[name]);
  });
  assert.deepEqual(reads,['sample.cdi3.json','sample.pose3.json','clips/look.motion3.json','absent.motion3.json','smile.exp3.json']);
  return data;
}

test('X03 · 目录清单只读引用的 JSON，去重、命名冲突、分组、范围、同批撤销和改名',async()=>{
  const s=start(),data=await input();
  const {report,command}=prepareImport(s.model,'cubism-model3',data,options);
  assert.deepEqual(report.clips.map(c=>c.id),['motion_Idle_1','motion_快_动作_1','exp_开口','exp_开口_2']);
  assert.deepEqual(report.display.requiresRanges,['NoRange']);
  assert.deepEqual(report.display.created,['ParamCustom']);
  assert.deepEqual(report.clips.map(c=>c.fadeIn),[.1,.2,1,1]);
  assert.deepEqual(report.clips.map(c=>c.fadeOut),[.35,.4,1,1]);
  assert.equal(report.external.length,3);
  assert.match(report.losses.join(' '),/sample\.pose3\.json/);
  assert.match(report.losses.join(' '),/absent.*escape/);
  assert.equal(s.model.revision,0);
  s.dispatch(command);
  assert.equal(s.model.revision,1);
  assert.deepEqual(s.model.rig.parameterGroups.map(g=>g.members),[['yaw','ParamCustom'],['open']]);
  assert.equal(s.model.rig.parameters.yaw.label,'左右');
  assert.deepEqual(exportFormat(s.model,'cubism-cdi3').data,display);
  const old=JSON.stringify(s.model.animation);
  s.dispatch({op:'undo'});assert.equal(s.model.animation.clips?.length??0,0);
  assert.equal(s.model.rig.parameterGroups,undefined);assert.equal(s.model.interop,undefined);
  s.dispatch({op:'redo'});assert.equal(JSON.stringify(s.model.animation),old);
  s.dispatch({op:'param.rename',map:{yaw:'脸.水平',ParamCustom:'星光'}});
  assert.deepEqual(exportFormat(s.model,'cubism-cdi3').data,display);
  const again=prepareImport(s.model,'cubism-model3',data,options);
  assert.equal(again.report.clips[0].id,'motion_Idle_1_2');
  assert.deepEqual(again.report.display.created,[]);
});

test('X03 · 迁移包写回分组、淡变和曲线，重开后 241 时刻参数一致',async()=>{
  const source=start(),target=start();
  source.dispatch(prepareImport(source.model,'cubism-model3',await input(),options).command);
  const {file,report}=await exportAssets(source.model);
  assert.equal(report.clips.length,4);
  const data=await readExchangeZip(file);
  const result=prepareImport(target.model,'cubism-model3',data);
  assert.deepEqual(result.report.losses,[]);
  target.dispatch(result.command);
  assert.equal(target.model.animation.clips[0].mix.fadeIn,.1);
  const [a,b]=[source,target].map(s=>createInstance(loadModel(JSON.stringify(s.model))));
  for(const actor of [a,b])actor.play(0,'motion_Idle_1');
  for(let i=0;i<=240;i++){
    const dt=i?1/240:0;
    assert.deepEqual(a.update(dt).pose,b.update(dt).pose);
  }
});

test('X03 · 嵌套目录、多清单、越界引用、没有可写入内容、显式标准范围',async()=>{
  const file=(p,data)=>({webkitRelativePath:'root/'+p,text:async()=>JSON.stringify(data)});
  const list=[file('dir/model.model3.json',manifest),file('other.model3.json',{}),
    ...Object.entries(files).map(([name,data])=>file('dir/'+name,data))];
  await assert.rejects(readModelFolder(list),/多模型/);
  assert.equal((await readModelFolder(list,'dir/model.model3.json')).assets.length,5);
  for(const bad of ['C:\\apps\\x.json','//foreign/x.json','..\\x.json','http://x.json','../a','data:,x.json','a.png'])
    assert.throws(()=>jsonPath(bad));
  const empty=await collectCubism({Version:3,FileReferences:{Moc:'a.moc3'}},()=>assert.fail());
  assert.equal(prepareImport(start().model,'cubism-model3',empty).command,null);
  const s=documentSession(blankProject('空白',80,80));
  s.dispatch(prepareImport(s.model,'cubism-cdi3',display,{useStandardRanges:true}).command);
  assert.equal(s.model.rig.parameters.ParamAngleX.max,30);
  assert.equal(s.model.rig.parameters.ParamCustom,undefined);
});

test('迁移包含参数改名、双眼共用、非标准 ID、负向增益和偏移',async()=>{
  const s=start();
  s.dispatch({op:'param.set',id:'blink',value:{min:0,max:1}});
  s.dispatch(prepareImport(s.model,'cubism-model3',await input(),options).command);
  const row=(Id,from,to)=>({Id,Target:'Parameter',Segments:[0,from,0,1,to]});
  const motion={Version:3,Meta:{Duration:1},Curves:[row('Pivot',5,15),row('ParamEyeLOpen',1,0),row('ParamEyeROpen',0,1)]};
  s.dispatch(prepareImport(s.model,'cubism-motion3',motion,{id:'angle',map:{Pivot:{target:'yaw',source:[5,15],invert:true}}}).command);
  s.dispatch({op:'param.rename',map:{ParamCustom:'星光',yaw:'转头'}});
  const pack=await exportAssets(s.model),raw=await readExchangeZip(pack.file);
  const t=start();
  t.dispatch({op:'param.set',id:'blink',value:{min:0,max:1}});
  const migrated=prepareImport(t.model,'cubism-model3',raw);
  assert.deepEqual(migrated.report.losses,[]);
  t.dispatch(migrated.command);
  assert.deepEqual(t.model.animation.clips.map(c=>[c.id,c.label]),s.model.animation.clips.map(c=>[c.id,c.label]));
  const before=s.model.animation.clips.at(-1),after=t.model.animation.clips.at(-1);
  assert.deepEqual(after.tracks.yaw,before.tracks['转头']);
  assert.deepEqual(after.mix.channels.blink.partner,before.mix.channels.blink.partner);
  assert.equal(t.model.rig.parameters.ParamCustom.max,2);
});
