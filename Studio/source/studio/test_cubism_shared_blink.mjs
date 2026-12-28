import test from 'node:test';
import assert from 'node:assert/strict';
import {blankProject} from './project-settings.mjs';
import {documentSession,sample} from './model.mjs';
import {prepareImport,exportFormat} from './interop.mjs';
import {briefReport} from './interop-asset-report.mjs';
import {readExchangeZip} from './cubism-files.mjs';
import {exportAssets} from './cubism-assets.mjs';
import {createInstance,loadModel} from './web-runtime.mjs';
import {findItems} from './ai-query.mjs';
import {prepareEdit} from './ai-task.mjs';

const motion='cubism-motion3',left='ParamEyeLOpen',right='ParamEyeROpen';
const pair=[left,right];
const key=(Id,start,end=start)=>({Target:'Parameter',Id,Segments:[0,start,0,1,end]});
const blink={...key('EyeBlink',.5),Target:'Model'};
const take=(...Curves)=>({Version:3,Meta:{Duration:1,FadeInTime:0,FadeOutTime:0},Curves});
const near=(v,w,tolerance=1e-8)=>assert.ok(Math.abs(v-w)<tolerance,v+' / '+w);
function fresh(parameters=['blink']){
  const model=blankProject('双眼试摆',200,200);
  for(const id of parameters){
    model.rig.parameters[id]={min:0,max:1,default:0};model.pose[id]=.1;
  }
  model.animation.duration=1;model.animation.loop=false;
  return documentSession(model);
}
function imported(data,ids=pair,options={},s=fresh()){
  const config={id:'take',layer:'layer',groups:{EyeBlink:ids},...options};
  const plan=prepareImport(s.model,motion,data,config);
  assert.deepEqual(plan.report.losses,[]);
  s.dispatch(plan.command);
  return {s,report:plan.report};
}
function values(model){
  const {data}=exportFormat(model,motion,{splitEffects:true});
  return Object.fromEntries(data.Curves.map(row=>[row.Id,row.Segments[1]]));
}

test('指定共轴成员分段改键，自动承接两侧原曲线，主轨、组轨与撤销都保留',()=>{
  const {s}=imported(take(blink,key(left,.2,.6)));
  const original=structuredClone(s.model.animation);
  const keys={clip:'take',member:right,guard:[19,41],fps:60,params:{blink:[[30,0]]}};
  const {draft,command}=prepareEdit(s,{keys});
  const next=draft.model.animation.clips[0];
  assert.deepEqual(next.tracks,original.clips[0].tracks);
  assert.deepEqual(next.mix.effects,original.clips[0].mix.effects);
  assert.equal(next.mix.channels.blink.partner.keys.length,5);
  for(let i=0;i<=960;i++){
    const t=i/960;
    if(t<=19/60||t>=41/60)near(sample(draft.model,t).blink,sample(s.model,t).blink);
  }
  near(sample(draft.model,.5).blink,.4);
  s.dispatch(command);
  const second=prepareEdit(s,{keys:{...keys,snap:.02,params:{blink:[[29,.1]]}}});
  assert.equal(second.result.keys.snapped.first[0].to,.5);
  assert.throws(()=>prepareEdit(s,{keys:{...keys,member:'unknown'}}),/member/);
  s.dispatch({op:'undo'});
  assert.deepEqual(s.model.animation,original);
});

test('X03 · 同一眨眼轴，眼睑独立动作与另一侧组值先分别换算、再平均',()=>{
  for(const [id,other] of [pair,pair.toReversed()]){
    const {s,report}=imported(take(blink,key(id,.2)));
    near(sample(s.model,.5).blink,.7);
    const {rows}=briefReport(report,['params','blink']);
    assert.equal(rows[0].id,id);
    assert.equal(rows[0].other,other);
    assert.equal(rows[0].effect,'EyeBlink');
    assert.equal(rows[0].otherFromEffect,'EyeBlink');
    const split=values(s.model);
    near(split[id],.1);near(split[other],.5);
    const snapshot=exportFormat(s.model,'cubism-exp3',{time:.5}).data.Parameters;
    near(snapshot.find(p=>p.Id===id).Value,.1);near(snapshot.find(p=>p.Id===other).Value,.5);
    const normal=exportFormat(s.model,motion).data;
    assert.deepEqual(normal.Curves.map(c=>c.Id),['EyeBlink',id]);
    near(sample(imported(normal).s.model,.5).blink,.7);
  }
});

test('X03 · 只给组内一眼乘开度，主副轨次序不影响同轴结果',()=>{
  for(const [a,b] of [pair,pair.toReversed()]){
    const open={[left]:.2,[right]:.8};
    const {s,report}=imported(take(blink,key(a,open[a]),key(b,open[b])),[left]);
    near(sample(s.model,.5).blink,.55);
    const split=values(s.model);
    near(split[left],.1);near(split[right],.8);
    const row=briefReport(report,['params','blink']).rows[0];
    assert.equal(row.effect,a===left?'EyeBlink':undefined);
    assert.equal(row.otherEffect,b===left?'EyeBlink':undefined);
  }
});

test('X03 · 显式双眼都由组生成，改单侧后拆轨，对侧不动，支持重开和撤销',()=>{
  const {s}=imported(take(blink));
  const original=exportFormat(s.model,motion);
  assert.deepEqual(original.data.Curves,[blink]);
  s.dispatch({op:'motion-key',clip:'take',name:'blink',time:.5,value:.9,curve:'linear'});
  near(sample(s.model,.5).blink,.7);
  const edited=exportFormat(s.model,motion);
  assert.deepEqual(edited.report.independentEffects,['EyeBlink']);
  assert.deepEqual(edited.data.Curves.map(c=>c.Id),pair);
  const reloaded=imported(edited.data).s;
  for(let i=0;i<=240;i++)near(sample(s.model,i/240).blink,sample(reloaded.model,i/240).blink);
  s.dispatch({op:'undo'});
  assert.deepEqual(exportFormat(s.model,motion),original);
});

async function roundtrip(model){
  const {file,report}=await exportAssets(model);
  assert.deepEqual(report.losses,[]);
  const collection=await readExchangeZip(file);
  const s=fresh(),plan=prepareImport(s.model,'cubism-model3',collection);
  assert.deepEqual(plan.report.losses,[]);
  for(const clip of plan.report.clips)assert.deepEqual(clip.losses,[]);
  s.dispatch(plan.command);
  s.dispatch({op:'motion-layer',id:'layer',clip:'take',start:0,end:1});
  return s;
}

test('X03 · 明确映射、仅声明单侧、自动别名和跳过对侧的差别重包后保持',async()=>{
  const data=take(blink,key(left,.2));
  for(const [config,expected] of [
    [{},.7],[{groups:undefined},.9],[{groups:{EyeBlink:[left]}},.9],
    [{map:{[right]:false}},.9],[{groups:{EyeBlink:[left,right,left]}},.7],
    [{map:{[right]:{target:'blink',gain:-.6,offset:.9}}},.75],
  ]){
    const {s}=imported(data,pair,config),copy=await roundtrip(s.model);
    for(const model of [s.model,copy.model])near(sample(model,.5).blink,expected);
  }
});

test('X03 · SDK 逐时刻对照，左侧专属淡入不传给右侧，迁移包和拆轨均保留',async()=>{
  const amount={...key('EyeBlink',.9,.3),Target:'Model'};
  const data=take(amount,{...key(left,.2,.9),FadeInTime:.5});
  const {s}=imported(data),copy=await roundtrip(s.model);
  const out=exportFormat(s.model,motion,{splitEffects:true});
  const split=imported(out.data).s;
  const actors=[s,copy,split].map(({model})=>createInstance(loadModel(JSON.stringify(model))));
  try{
    for(let i=0;i<=960;i++){
      const t=i/960,fade=t<.5?(1-Math.cos(2*Math.PI*t))/2:1,group=.9-.6*t;
      const primary=.1+fade*(1-(.2+.7*t)*group-.1),partner=1-group;
      for(const actor of actors)near(actor.seek(t).pose.blink,(primary+partner)/2,1e-6);
    }
  }finally{for(const actor of actors)actor.dispose();}
});

const atEye={clip:'take',name:'blink',member:right,time:.5};
const write={op:'motion-key',...atEye,value:.2,curve:'linear'};
const getClip=s=>s.model.animation.clips[0];

test('X03 · AI 只改共用轴的右眼，预检、另存、重包后左右与合成值分别校验',async()=>{
  const {s}=imported(take(blink,key(left,.2))),before=structuredClone(getClip(s));
  const query=findItems(s.model,{kind:'tracks',clip:'take',q:right,at:.5});
  assert.equal(query.total,1);
  const [row]=query.items;
  assert.equal(row.member,right);
  assert.equal(row.fromEffect,'EyeBlink');
  assert.equal(row.target,'blink');
  assert.deepEqual([row.gain,row.origin],[-1,1]);
  const {command,draft}=prepareEdit(s,{revision:query.revision,ops:[write]});
  assert.deepEqual(getClip(s),before);
  near(sample(draft.model,.5).blink,.55);
  s.dispatch(command);
  assert.deepEqual(getClip(s).tracks,before.tracks);
  assert.deepEqual(getClip(s).mix.effects,before.mix.effects);
  const out=exportFormat(s.model,motion);
  assert.deepEqual(out.report.independentEffects,['EyeBlink']);
  const both=imported(out.data,pair,{},fresh(['blinkL','blinkR'])).s.model;
  for(let i=0;i<=240;i++){
    const t=i/240,pose=sample(both,t);
    near(pose.blinkL,.9);
    near(pose.blinkR,.2+.6*Math.abs(t-.5));
  }
  const updated=documentSession(JSON.parse(JSON.stringify(s.model)));
  const split=imported(out.data).s;
  for(const actor of [s,updated,split,await roundtrip(s.model)]){
    for(let i=0;i<=240;i++)near(sample(actor.model,i/240).blink,sample(s.model,i/240).blink);
    const params=exportFormat(actor.model,'cubism-exp3',{time:.5}).data.Parameters;
    near(params.find(p=>p.Id===left).Value,.1);
    near(params.find(p=>p.Id===right).Value,.8);
    near(sample(actor.model,.5).blink,.55);
  }
  s.dispatch({op:'undo'});
  assert.deepEqual(getClip(s),before);
  near(sample(s.model,.5).blink,.7);
});

test('X03 · 两眼明确点名，拒绝错 ID、越界和末键删除，批量失败不改任一侧',()=>{
  const {s}=imported(take(blink,key(left,.2))),before=structuredClone(getClip(s));
  for(const member of [null,1,'','ParamEyeROpenX',left+' ']){
    assert.throws(()=>prepareEdit(s,{ops:[write,{...write,member}]}),error=>error.at==='ops[1]'&&error.message.includes('member'));
  }
  assert.throws(()=>s.dispatch({...write,clip:undefined}),/member/);
  assert.throws(()=>s.dispatch({...write,value:1.1}),/无效/);
  assert.deepEqual(getClip(s),before);
  s.dispatch(write);
  s.dispatch({op:'motion-key-move',...atEye,to:.7});
  near(sample(s.model,.7).blink,.55);
  assert.deepEqual(getClip(s).tracks,before.tracks);
  s.dispatch({op:'motion-key-remove',...atEye,time:.7});
  assert.deepEqual(getClip(s),before);
  for(const member of pair){
    s.dispatch({op:'motion-key-remove',...atEye,member,time:1});
    assert.throws(()=>s.dispatch({op:'motion-key-remove',...atEye,member,time:0}),/至少保留/);
  }
});

test('单精度公共轴下独立成员按原始秒数求值，紧邻保护边界的旧曲线不漂移',()=>{
  const s=fresh(),at=Math.fround(.79999995);
  s.model.rig.parameters.blink.timePrecision='float32';
  const segments=[0,1,0,.79999992,1,0,.80000017,0,0,1,0];
  imported(take(key(left,.5),{...key(right,1),Segments:segments}),pair,{},s);
  const keys={clip:'take',member:right,guard:[.25,at],params:{blink:[[.5,.25]]}};
  const {draft}=prepareEdit(s,{keys});
  for(const t of [0,.25,at,.8,.8000001,.8000002,1])near(sample(draft.model,t).blink,sample(s.model,t).blink);
  assert.notEqual(sample(s.model,.5).blink,sample(draft.model,.5).blink);
  const collision=.799999921;
  assert.equal(Math.fround(collision),Math.fround(.79999992));
  assert.throws(()=>prepareEdit(s,{keys:{...keys,guard:[.25,collision]}}),{at:'keys.guard',message:/单精度时刻/});
});

test('加法与乘法混合的主轨使用原始秒数分段，不让单精度改写临近旧键',()=>{
  for(const mode of ['add','multiply']){
    const {s}=imported(take(key(left,.5)));
    const clip=getClip(s);
    s.model.rig.parameters.blink.timePrecision='float32';
    clip.mix.channels.blink.mode=mode;
    clip.tracks.blink=[[0,.15,'linear'],[.79999992,.15,'linear'],[.80000017,.9,'linear'],[1,.9]];
    const original=documentSession(structuredClone(s.model));
    const at=Math.fround(.79999995);
    const keys={clip:'take',guard:[.25,at],params:{blink:[[.5,.55]]}};
    const {draft}=prepareEdit(original,{keys});
    for(const t of [0,.25,at,.8,.8000001,.8000002,1])near(sample(draft.model,t).blink,sample(original.model,t).blink);
    assert.notEqual(sample(original.model,.5).blink,sample(draft.model,.5).blink);
  }
});
