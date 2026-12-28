import test from 'node:test';
import assert from 'node:assert/strict';
import {blankProject} from './project-settings.mjs';
import {documentSession,sample} from './model.mjs';
import {prepareImport,exportFormat} from './interop.mjs';
import {applyModelEffect} from './motion-channel-mix.mjs';
import {readExchangeZip} from './cubism-files.mjs';
import {exportAssets} from './cubism-assets.mjs';
import {createInstance,loadModel} from './web-runtime.mjs';

const motion='cubism-motion3',expression='cubism-exp3';
const groups={EyeBlink:['ParamEyeLOpen','ParamEyeROpen'],LipSync:['ParamMouthOpenY','Voice']};
const map={Voice:{target:'breath',gain:.5,offset:.25}};
const amount=(Id,Segments)=>({Target:'Model',Id,Segments});
const channel=(Id,Segments,settings)=>({Target:'Parameter',Id,Segments,...settings});
const eye=amount('EyeBlink',[0,.84,1,.2,.15,.55,.62,.8,.4,0,2,.7]);
const lip=amount('LipSync',[0,.05,0,.8,.35,0,2,.1]);
const left=channel('ParamEyeLOpen',[0,.4,1,.32,1,.39,.1,.79,.7,0,2,.2],{FadeInTime:.125,FadeOutTime:.375});
const mouth=channel('ParamMouthOpenY',[0,.15,1,.24,.08,.5,.4,.69,.2,0,2,.5]);
const take=(...Curves)=>({Version:3,Meta:{Duration:2,Fps:30,FadeInTime:0,FadeOutTime:0},Curves});

function fresh(oneEye=false){
  const m=blankProject('日照',200,200),ids=oneEye?['blink']:['blinkL','blinkR'];
  for(const id of [...ids,'open','breath']){
    m.rig.parameters[id]={min:0,max:1,default:0};
    m.pose[id]=.1;
  }
  m.animation.duration=2;m.animation.loop=false;
  return documentSession(m);
}
function imported(data,format=motion,oneEye=false){
  const s=fresh(oneEye),plan=prepareImport(s.model,format,data,{id:'piece',layer:'test',groups,map});
  assert.deepEqual(plan.report.losses,[]);
  s.dispatch(plan.command);
  return s;
}
const replace=(s,name)=>s.dispatch({op:'motion-key',clip:'piece',name,time:.75,value:.92,curve:'linear'});
function compare(m,output,oneEye=false){
  const reloaded=imported(output.data,motion,oneEye);
  let peak=0;
  const times=[...Array.from({length:1921},(_,i)=>i/960),.5-1e-8,.5+1e-8,1-1e-8,1+1e-8];
  for(const t of times){
    const src=sample(m,t),dst=sample(reloaded.model,t);
    for(const id of Object.keys(src))peak=Math.max(peak,Math.abs(src[id]-dst[id]));
  }
  assert.ok(peak<.00001,'最大姿态偏差 '+peak);
  return peak;
}

test('X03 · 先在外部参数空间计算开眼乘积、反向增益和非零基点口型叠加',()=>{
  assert.equal(applyModelEffect({origin:1,gain:-1},.6,'EyeBlink',.25),.9);
  assert.equal(applyModelEffect({origin:.5,gain:2},.75,'EyeBlink',.25),.5625);
  assert.equal(applyModelEffect({origin:.25,gain:.5},.5,'LipSync',.25),.625);
});

test('X03 · 双眼仅由组控制，改一侧后仍可导出，撤销后保留模型曲线',()=>{
  const s=imported(take(eye,lip));
  const before=exportFormat(s.model,motion);
  replace(s,'blinkR');
  const out=exportFormat(s.model,motion);
  assert.equal(compare(s.model,out),0);
  assert.deepEqual(out.report.independentEffects,['EyeBlink']);
  assert.deepEqual(out.data.Curves.map(r=>r.Id),['LipSync','ParamEyeLOpen','ParamEyeROpen']);
  s.dispatch({op:'undo'});
  assert.deepEqual(exportFormat(s.model,motion),before);
});
test('X03 · 修改一个从组派生的参数不会改变同组独立曲线的动作，口型和开眼均保留',()=>{
  const s=imported(take(eye,lip,left,mouth));
  replace(s,'blinkR');replace(s,'breath');
  const out=exportFormat(s.model,motion);
  compare(s.model,out);
  assert.ok(out.data.Curves.every(r=>r.Target==='Parameter'));
  assert.equal(out.data.Curves.find(r=>r.Id===left.Id).FadeOutTime,.375);
});
test('X03 · motion3 取样为 exp3 时保留模型眨眼乘积、口型叠加与反向参数',()=>{
  const {model}=imported(take(eye,lip,left,mouth));
  for(const time of [.35,.78,1.25]){
    const out=exportFormat(model,expression,{time}),source=sample(model,time);
    const restored=sample(imported(out.data,expression).model,1);
    for(const id of Object.keys(source))
      assert.ok(Math.abs(restored[id]-source[id])<1e-7,id+' '+restored[id]+' vs '+source[id]);
  }
});
test('X03 · 强制独立曲线保留阶跃两侧、逆向保持和共享一个眨眼滑杆的双眼',()=>{
  const changed=amount('EyeBlink',[0,.6,2,.5,.9,3,1,.2,0,2,.6]);
  const right=channel('ParamEyeROpen',[0,.15,0,1,.7,2,2,.5]);
  const s=imported(take(changed,left,right),motion,true);
  const out=exportFormat(s.model,motion,{splitEffects:true});
  assert.deepEqual(out.data.Curves.map(r=>r.Id),['ParamEyeLOpen','ParamEyeROpen']);
  compare(s.model,out,true);
});

test('X03 · 单文件自定义分组、默认同名分组和独立曲线打包后按片段回读，SDK 逐帧复核',async()=>{
  const s=imported(take(eye,lip,left,mouth)),target=fresh();
  s.dispatch(prepareImport(s.model,motion,take(lip,mouth),{id:'solo'}).command);
  s.dispatch(prepareImport(s.model,motion,take(eye,lip,left,mouth),{id:'edit',groups,map}).command);
  s.dispatch({op:'motion-key',clip:'edit',name:'blinkR',time:.75,value:.92,curve:'linear'});
  const {file,report}=await exportAssets(s.model);
  assert.deepEqual(report.losses,[]);
  const data=await readExchangeZip(file);
  const result=prepareImport(target.model,'cubism-model3',data);
  assert.deepEqual(result.report.losses,[]);
  for(const item of result.report.clips)assert.deepEqual(item.losses,[]);
  target.dispatch(result.command);
  assert.equal(target.model.animation.clips[0].mix.channels.breath?.id,'Voice');
  assert.equal(target.model.animation.clips[1].mix.channels.breath,undefined);
  const source=structuredClone(s.model);
  source.animation.layers=[];
  for(const id of ['piece','solo','edit']){
    const actors=[source,target.model].map(model=>createInstance(loadModel(JSON.stringify(model))));
    for(const actor of actors)actor.play(0,id);
    let peak=0;
    for(let i=0;i<=480;i++){
      const [a,b]=actors.map(actor=>actor.update(i/240-actor.elapsed).pose);
      for(const key of Object.keys(a))peak=Math.max(peak,Math.abs(a[key]-b[key]));
    }
    assert.ok(peak<1e-5,id+' 最大姿态偏差 '+peak);
  }
});

test('X03 · 叠加超过目标范围时动作与静态表情都可回读，报告限幅和逐轨淡变',()=>{
  const high=channel('ParamMouthOpenY',[0,.94,0,2,.97],{FadeInTime:.1});
  const {model}=imported(take(lip,high));
  const out=exportFormat(model,expression,{time:.8});
  assert.ok(out.report.losses.some(s=>s.includes('限幅')));
  assert.ok(out.report.losses.some(s=>s.includes('整体淡变')));
  assert.equal(sample(imported(out.data,expression).model,1).open,1);
  const independent=exportFormat(model,motion,{splitEffects:true});
  assert.ok(independent.report.losses.some(s=>s.includes('限幅')));
  assert.equal(sample(imported(independent.data).model,.8).open,1);
});
