import test from 'node:test';
import assert from 'node:assert/strict';
import {documentSession,sample} from './model.mjs';
import {blankProject} from './project-settings.mjs';
import {prepareImport,exportFormat} from './interop.mjs';
import {motionEventsBetween} from './motion-events.mjs';
import {createInstance,loadModel} from './web-runtime.mjs';

function start(){
  const m=blankProject('晨风',120,120);
  m.rig.parameters={yaw:{min:-1,max:1,default:0},blink:{min:0,max:1,default:0},
    open:{min:0,max:1,default:0},light:{min:0,max:1,default:0}};
  m.animation.duration=2;m.animation.loop=false;
  m.pose={yaw:.2,blink:.3,open:.2,light:.6};
  return documentSession(m);
}
const motion='cubism-motion3',exp='cubism-exp3';
const curve=(Id,Segments,more={})=>({Target:'Parameter',Id,Segments,...more});
const source={Version:3,Meta:{Duration:2,Fps:60,FadeInTime:1.25,FadeOutTime:1.5},Curves:[
  curve('ParamAngleX',[0,0,1,2/3,30,4/3,-30,2,0],{FadeInTime:.25,FadeOutTime:.5}),
  curve('ParamEyeLOpen',[0,1,0,2,0]),curve('ParamEyeROpen',[0,1,0,2,.5]),
  curve('ParamMouthOpenY',[0,.5,0,2,.5]),curve('Light',[0,5,0,2,15],{Target:'PartOpacity'})],
  UserData:[{Time:.625,Value:'击中'}, {Time:1.5,Value:'done'}]};
const config={id:'take',layer:'main',map:{Light:{target:'light',source:[5,15],range:[1,0]}}};
const fade=t=>(1-Math.cos(Math.PI*Math.min(1,t)))/2;
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,a+' / '+b);
function read(session,type,data,options){
  const {command,report}=prepareImport(session.model,type,data,options);
  assert.deepEqual(report.losses,[]);session.dispatch(command);return report;
}

test('X03 · 同值端点双向起伏、映射、双眼独立、逐轨与重叠淡变、事件、往返 241 帧',()=>{
  const first=start(),second=start();
  const report=read(first,motion,source,config);
  assert.equal(report.events,2);assert.equal(report.tracks.length,4);
  const out=exportFormat(first.model,motion);
  assert.equal(out.data.Meta.CurveCount,5);
  assert.equal(out.data.Meta.TotalUserDataSize,10);
  assert.deepEqual(out.data.UserData,source.UserData);
  read(second,motion,out.data,config);
  for(let i=0;i<=240;i++){
    const t=i/120,u=t/2,w=fade(t/1.25)*fade((2-t)/1.5);
    const value=3*(1-u)*u*(1-2*u);
    const pose=sample(first.model,t),copy=sample(second.model,t);
    near(pose.yaw,.2+fade(t/.25)*fade((2-t)/.5)*(value-.2));
    near(pose.blink,.3+w*(.75*u-.3));
    near(pose.open,.2+w*.3);near(pose.light,.6+w*(1-u-.6));
    for(const key of Object.keys(pose))near(pose[key],copy[key]);
  }
  assert.deepEqual(motionEventsBetween(first.model,0,2).map(e=>[e.time,e.name]),[[.625,'击中'],[1.5,'done']]);
  first.dispatch({op:'undo'});assert.equal(first.model.animation.clips?.length??0,0);
});

test('X03 · 覆盖、乘法和负向加法基于当前姿态，反向开眼也保留基点，支持 SDK 独立播放',()=>{
  const s=start(),data={Type:'Live2D Expression',FadeInTime:.5,FadeOutTime:.25,Parameters:[
    {Id:'ParamAngleX',Value:-9,Blend:'Add'},{Id:'ParamEyeLOpen',Value:.6,Blend:'Multiply'},
    {Id:'ParamMouthOpenY',Value:1.8,Blend:'Multiply'},{Id:'light',Value:.12,Blend:'Overwrite'}]};
  read(s,exp,data,{id:'face',layer:'take'});
  s.dispatch({op:'track',name:'open',keys:[[0,.1,'linear'],[2,.5]]});
  const actor=start();read(actor,exp,data,{id:'face'});
  const runtime=createInstance(loadModel(actor.model));runtime.play(0,'face');
  for(let i=0;i<=120;i++){
    const t=i/60,p=sample(s.model,t),w=fade(t/.5)*fade((2-t)/.25);
    near(p.yaw,.2-.3*w);near(p.blink,.3+.7*.4*w);
    near(p.open,(.1+.2*t)*(1+.8*w));near(p.light,.6+(.12-.6)*w);
    const r=runtime.update(t-runtime.elapsed).pose;
    near(r.yaw,p.yaw);near(r.blink,p.blink);near(r.open,.2*(1+.8*w));
  }
  const out=exportFormat(s.model,exp);
  for(const [i,r] of out.data.Parameters.entries()){
    const v=data.Parameters[i];assert.equal(v.Id,r.Id);assert.equal(v.Blend,r.Blend);near(v.Value,r.Value);
  }
  runtime.dispose();
});

test('X03 · Model 眨眼和口型组，缺少独立参数曲线时使用组值',()=>{
  const data={Version:3,Meta:{Duration:2,FadeInTime:0,FadeOutTime:0},Curves:[
    curve('EyeBlink',[0,.4,0,2,.8],{Target:'Model'}),curve('LipSync',[0,.2,0,2,.4],{Target:'Model'}),
    curve('ParamEyeLOpen',[0,.7,0,2,.5])]};
  const s=start();read(s,motion,data,{id:'groups',layer:'drive'});
  const out=exportFormat(s.model,motion);
  const copy=start();read(copy,motion,out.data,{id:'groups',layer:'drive'});
  for(let i=0;i<=60;i++){
    const t=i/30,p=sample(s.model,t);
    near(p.blink,1-(.7-.1*t)*(.4+.2*t));near(p.open,.2+.1*t);
    near(sample(copy.model,t).blink,p.blink);
  }
});

test('新建层沿用片段淡变，事件阈值以实际交叠权重为准，拒绝字符串参数',()=>{
  const s=start();read(s,motion,source,{...config,layer:null});
  s.dispatch({op:'motion-layer',id:'test',clip:'take',eventMinWeight:.495});
  assert.equal(s.model.animation.layers[0].fadeIn,1.25);
  assert.deepEqual(motionEventsBetween(s.model,0,2),[]);
  s.dispatch({op:'motion-layer',id:'test',eventMinWeight:.48});
  assert.deepEqual(motionEventsBetween(s.model,0,2).map(e=>e.time),[.625]);
  assert.throws(()=>prepareImport(s.model,exp,{Parameters:[{Id:'light',Value:'0.2'}]},{}),/数值/);
});
