import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {blankProject} from './project-settings.mjs';
import {documentSession} from './model.mjs';
import {prepareImport} from './interop.mjs';
import {exportMixedMotion} from './interop-asset-bake.mjs';
import {poseEvaluator,sampleAuthoredMotion} from './motion-runtime.mjs';
import {step} from './example-step.mjs';
import {grip} from './example-grip.mjs';
import {turn} from './example-turn.mjs';
import {readCurve} from './cubism-curves.mjs';
import {sampleTrack} from './value-curve.mjs';
import {briefReport} from './interop-asset-report.mjs';

function faceShot(){
  const m=blankProject('Mixed',160,120),s=documentSession(m);
  for(const id of ['blink','open'])s.dispatch({op:'param.set',id,value:{min:0,max:1,default:0}});
  const param=(Id,Segments)=>({Target:'Parameter',Id,Segments});
  const model=(Id,Segments)=>({Target:'Model',Id,Segments});
  const data={Version:3,Meta:{Duration:1,FadeInTime:.05,FadeOutTime:.08,Loop:true},Curves:[
    param('ParamEyeLOpen',[0,1]),param('ParamEyeROpen',[0,1,2,.375,.2,3,.5,1]),
    model('EyeBlink',[0,1,2,.125,0,3,.25,1]),
    param('ParamMouthOpenY',[0,.2]),model('LipSync',[0,0,2,.625,.6,2,.6252,0])
  ],UserData:[{Time:.125,Value:'A'},{Time:.125,Value:'B'},{Time:.875,Value:'turn'}]};
  s.dispatch(prepareImport(m,'cubism-motion3',data,{id:'take'}).command);
  s.dispatch({op:'motion-layer',clip:'take',id:'forward',start:0,end:2,loop:true});
  s.dispatch({op:'motion-layer',clip:'take',id:'reverse',start:2,end:4,loop:true,rate:-1,offset:1});
  s.dispatch({op:'motion-event',id:'root',time:.125});
  s.dispatch({op:'motion-event',id:'start',time:0});
  s.dispatch({op:'motion-event',id:'end',time:4});
  return m;
}

function reopened(model,data){
  const target=blankProject('reopen',100,100);
  target.rig.parameters=structuredClone(model.rig.parameters);
  target.pose={...model.pose};
  target.animation.duration=data.Meta.Duration;
  const session=documentSession(target);
  const {command,report}=prepareImport(target,'cubism-motion3',JSON.parse(JSON.stringify(data)),{layer:'replay'});
  assert.deepEqual(report.losses,[]);
  session.dispatch(command);
  return documentSession(JSON.parse(JSON.stringify(target))).model;
}

test('混合资产 · 每次眼睛阶跃、极短口型、同帧事件和整段循环都按播放器可见时刻保留',()=>{
  const model=faceShot(),old=structuredClone(model);
  const {data,report}=exportMixedMotion(model,{bake:{face:true,fps:1}});
  assert.deepEqual(model,old);
  assert.equal(data.Meta.Loop,true);
  assert.equal(data.Meta.FadeInTime,0);
  assert.equal(data.Meta.FadeOutTime,0);
  assert.equal(report.bake.events,15);
  assert.deepEqual(report.losses,[]);
  const expected=[[0,'start'],[.125,'root'],[.125,'A'],[.125,'B'],[.875,'turn'],
    [1.125,'A'],[1.125,'B'],[1.875,'turn'],[2.125,'turn'],[2.875,'A'],[2.875,'B'],
    [3.125,'turn'],[3.875,'A'],[3.875,'B'],[4,'end']];
  assert.deepEqual(data.UserData.map(v=>[v.Time,v.Value]),expected);
  assert.deepEqual(data.Curves.map(r=>r.Id),['ParamEyeLOpen','ParamEyeROpen','ParamMouthOpenY']);
  const target=reopened(model,data);
  assert.deepEqual(target.animation.clips[0].events.map(e=>[e.time,e.name]),expected);
  const times=Array.from({length:5349},(_,i)=>i/1337);
  for(const start of [0,1,2,3])for(const key of [.125,.375,.625,.6251,.6252])
    for(const dt of [-1e-7,0,1e-7])times.push(start+(start<2?key:1-key)+dt);
  for(const time of times){
    const actual=sampleAuthoredMotion(target,time),source=sampleAuthoredMotion(model,time);
    for(const id of ['blink','open'])assert.ok(Math.abs(actual[id]-source[id])<.001,id+' '+time);
  }
  assert.equal(sampleAuthoredMotion(target,.125).blink,1);
  assert.equal(sampleAuthoredMotion(target,.375).blink,.4);
  assert.equal(sampleAuthoredMotion(target,.6252).open,.2);
});

test('混合资产 · 局部时间归零，读回时还原原事件顺序及片段首尾值',()=>{
  const model=faceShot();
  const {data,report}=exportMixedMotion(model,{bake:{from:.125,to:2.875,face:true,channels:['blink']}});
  assert.equal(data.Meta.Duration,2.75);
  assert.equal(data.Meta.Loop,false);
  assert.equal(report.bake.channels,1);
  assert.equal(data.Curves.length,2);
  assert.deepEqual(data.UserData.slice(0,3).map(e=>[e.Time,e.Value]),[[0,'root'],[0,'A'],[0,'B']]);
  assert.deepEqual(data.UserData.slice(-2).map(e=>[e.Time,e.Value]),[[2.75,'A'],[2.75,'B']]);
  const target=reopened(model,data);
  for(const t of [0,.000001,1,1.000001,2.749999,2.75])
    assert.equal(sampleAuthoredMotion(target,t).blink,sampleAuthoredMotion(model,t+.125).blink);
});

function crystal(){
  const read=name=>JSON.parse(readFileSync(new URL('./examples/'+name,import.meta.url),'utf8'));
  const m=read('crystal.svgrig.json'),s=documentSession(m);
  const opt={id:'look',layer:'shot',start:1.4,map:{Openness:{target:'blink',source:[0,1],invert:true}}};
  s.dispatch(prepareImport(m,'cubism-motion3',read('ai-look.motion3.json'),opt).command);
  return m;
}

test('混合资产 · 水晶精灵淡入幅度超差时补采，再用不同频率逐点核对实际写出的曲线',()=>{
  const m=crystal(),old=structuredClone(m);
  for(const bake of [true,{from:1.4,to:2.6,channels:['yaw','blink'],face:true}]){
    const {data,report}=exportMixedMotion(m,{bake});
    const {from,to,firstError,maxError,tolerance,added}=report.bake;
    assert.ok(firstError>tolerance&&maxError<tolerance&&added>0);
    assert.equal(data.UserData[0].Time,2-from);
    const curves=data.Curves.map(c=>[c.Id,readCurve(c.Segments)]);
    const count=bake.face?3001:7501;
    for(let i=0;i<=count;i++){
      const t=i===count?to:from+i*(to-from)/count;
      const pose=sampleAuthoredMotion(m,t);
      for(const [id,keys] of curves){
        const value=sampleTrack(keys,t-from);
        const expected=id==='ParamAngleX'?pose.yaw/.6:id.startsWith('ParamEye')?1-pose.blink:pose[id];
        assert.ok(Math.abs(value-expected)*(id==='ParamAngleX' ? .6 : 1)<tolerance,id+' '+t);
      }
    }
    assert.deepEqual(m,old);
  }
});

test('混合资产 · 局部表演沿用原时钟的滑块、参数驱动与摆链输出',()=>{
  const cuts=[
    [grip(),{from:.4,to:1.8},['bias','charge','cloth1','cloth2','cloth3']],
    [turn(),{from:.372,to:1.672,channels:['yaw','sway','chime']},['yaw','sway','chime']]
  ];
  for(const [m,bake,channels] of cuts){
    documentSession(m);
    const {data}=exportMixedMotion(m,{bake});
    assert.deepEqual(data.Curves.map(c=>c.Id),channels);
    const target=reopened(m,data),evaluate=poseEvaluator(m);
    for(let i=0;i<=512;i++){
      const t=bake.from+(bake.to-bake.from)*i/512;
      const wanted=evaluate(sampleAuthoredMotion(m,t),{time:t,animation:true});
      const actual=sampleAuthoredMotion(target,t-bake.from);
      for(const id of channels)assert.ok(Math.abs(wanted[id]-actual[id])<.001,id+' '+t);
    }
  }
});

test('混合资产 · 对骨属性、声音和事件负载提示损失，文字仍可用',()=>{
  const m=step(),old=structuredClone(m);
  const {data,report}=exportMixedMotion(m,{bake:{from:.2,to:1.3}});
  assert.ok(briefReport(report,['issues','骨']).matched);
  assert.equal(briefReport(report,['issues','声音']).matched,2);
  assert.equal(briefReport(report,['issues','事件']).matched,1);
  assert.deepEqual(data.UserData,[{Time:.6-.2,Value:'踏板'}]);
  assert.equal(JSON.stringify(data).includes('front'),false);
  assert.deepEqual(m,old);
});

test('混合资产 · 无效字段、ID 重名和过密时段不冒充成功，不主动降帧',()=>{
  const m=crystal(),run=options=>exportMixedMotion(m,options);
  const invalid=field=>e=>e.at==='asset.options.bake'+field;
  for(const options of [{id:'look'},{main:true},{ids:['look']}])
    assert.throws(()=>run({...options,bake:true}),invalid(''));
  for(const [key,value] of Object.entries({fps:0,face:2,tolerance:0,channels:['none'],from:7,to:-1,low:1}))
    assert.throws(()=>run({bake:{[key]:value}}),invalid('.'+key));
  assert.throws(()=>run({bake:{channels:['yaw']},map:{blink:'EYE'}}),e=>e.at==='asset.options.map');
  assert.throws(()=>run({bake:true,map:{yaw:'blink'}}),e=>e.at==='asset.options.map');
  const alias=run({bake:{channels:['yaw']},map:{yaw:'Turn'}});
  assert.equal(alias.data.Curves[0].Id,'Turn');
  m.rig.parameters.yaw.repeat=true;
  assert.throws(()=>run({bake:true}),invalid('.channels'));
  m.animation.duration=200;
  assert.throws(()=>run({bake:{channels:['blink']}}),/缩短/);
});
