import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {reviewTake} from './take-review.mjs';
import {takeTracking} from './take-tracking.mjs';
import {prepareEdit} from './ai-task.mjs';
import {sampleItems} from './ai-query.mjs';
import {documentSession} from './model.mjs';
import {sampleAuthoredMotion,sampleMotion} from './motion-runtime.mjs';
import {fox} from './example-fox.mjs';

const fixture=file=>JSON.parse(readFileSync(new URL('./examples/'+file+'.json',import.meta.url)));
const marked=fixture('face-marked-take'),repair=fixture('face-repair');
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' ≠ '+b);

test('跟踪场记只附在采样姿态和停录尾帧，不保存图像、声级或设备名',()=>{
  const notes=takeTracking(),frames=Array.from({length:6},()=>({}));
  const observe=(n,hasFace)=>notes.observe(n,'link',{hasFace,level:.85,image:'private'});
  observe(1,true);observe(2,true);
  observe(2,false);observe(3,true);
  observe(4,false);observe(5,true);observe(5,false);
  notes.attach(frames);
  assert.deepEqual(frames,[{tracking:'tracked'},{},{},{tracking:'missing'},{tracking:'tracked'},{tracking:'missing'}]);
});

test('无活动来源、等待首个信号、校准和来源切换均独立于信号中断',()=>{
  const notes=takeTracking(),frames=Array.from({length:6},()=>({}));
  notes.observe(1,'idle',{});
  notes.observe(2,'link',{hasSound:true});
  notes.observe(3,'link',{hasFace:true,calibrating:true});
  notes.observe(4,'link',{hasFace:true});
  notes.observe(5,'link',{hasFace:false});
  notes.observe(6,'demo',{hasFace:false});
  notes.attach(frames);
  assert.deepEqual(frames.map(f=>f.tracking),['idle','waiting','calibrating','tracked','missing','waiting']);
});

test('以首帧为零点，分开列出跟踪中断、采样空档、闭眼区间和各路峰值',()=>{
  const before=structuredClone(marked),report=reviewTake(fox(),marked);
  assert.deepEqual(report,{duration:marked.at(-1).time-marked[0].time,frames:20,channels:['yaw','blink','open'],
    gaps:{above:.15,count:1,ranges:[[.65,.95]]},
    tracking:{states:['tracked','missing'],missing:{count:1,ranges:[[.25,.5]],anchors:[[.2,.55]]}},
    peaks:{yaw:[.25,-1],blink:[.25,1],open:[.35,.91]},
    closed:{count:2,ranges:[[.25,.5],[.95,1.05]]}});
  assert.deepEqual(marked,before);
});

test('录制时长经 JSON 往返后可直接作为新主轴终点，保留最后一帧',()=>{
  for(const start of [100,200]){
    const frames=[{time:start,pose:{yaw:0}},{time:start+7.5263,pose:{yaw:.75}}];
    const duration=frames[1].time-start,session=documentSession(fox());
    assert.notEqual(duration,7.5263);
    for(const brief of [true,false]){
      const summary=JSON.parse(JSON.stringify(reviewTake(session.model,frames,{brief})));
      assert.equal(summary.duration,duration);
    }
    const terminal=reviewTake(session.model,frames,{times:[duration],brief:true});
    assert.deepEqual(terminal.rows,[[duration,.75]]);
    const {model}=prepareEdit(session,{timeline:{reset:true,duration},performance:{recording:{frames}}}).draft;
    assert.equal(model.animation.layers[0].end,duration);
    assert.deepEqual(sampleItems(model,{times:[duration],params:['yaw']}).rows,[[duration,.75]]);
    assert.throws(()=>sampleItems(model,{times:[duration+1e-12],params:['yaw']}),/主轴/);
  }
});

test('片段核对不替代主轴求值，刻意留在终点前的亚帧间隙仍然生效',()=>{
  const frames=[{time:0,pose:{yaw:0}},{time:1,pose:{yaw:.75}}],duration=1+1e-12;
  const {model}=prepareEdit(documentSession(fox()),{timeline:{reset:true,duration},
    performance:{recording:{frames}}}).draft;
  assert.equal(reviewTake(model,frames,{check:{}}).check.failed,0);
  assert.equal(model.animation.layers[0].end,1);
  assert.equal(sampleAuthoredMotion(model,duration).yaw,model.pose.yaw);
  assert.notEqual(model.pose.yaw,.75);
});

test('局部回读继承前面的状态，选最近实测帧，不把采样空档当作姿态',()=>{
  const q=reviewTake(fox(),marked,{from:.3,to:.45,times:[.319,.41],channels:['open']});
  assert.deepEqual(q.tracking,{states:['missing'],missing:{count:1,ranges:[[.3,.45]],anchors:[null]}});
  assert.equal(q.closed,undefined);
  assert.deepEqual(q.samples,[{at:.3,pose:{open:.85}},{at:.4,pose:{open:.72}}]);
  const gap=reviewTake(fox(),marked,{from:.7,to:.85});
  assert.equal(gap.frames,0);assert.deepEqual(gap.gaps.ranges,[[.65,.95]]);
  assert.throws(()=>reviewTake(fox(),marked,{from:.7,to:.85,times:[.75]}),/采样/);
});

test('等待、校准和闲置单独标记，跨空档的失跟没有自动锚点',()=>{
  const rows=structuredClone(marked);
  rows[0].tracking='waiting';rows[2].tracking='calibrating';rows[3].tracking='tracked';
  rows[13].tracking='missing';rows[14].tracking='tracked';rows[18].tracking='idle';
  const result=reviewTake(fox(),rows,{from:.01,to:1.2});
  assert.deepEqual(result.span,[.05,rows.at(-1).time-rows[0].time]);
  assert.deepEqual(result.tracking.waiting.ranges,[[.05,.05]]);
  assert.deepEqual(result.tracking.calibrating.ranges,[[.1,.1]]);
  assert.deepEqual(result.tracking.idle.ranges,[[1.15,result.duration]]);
  assert.deepEqual(result.tracking.missing.anchors,[[.2,.55],null]);
  assert.equal(reviewTake(fox(),rows,{from:.95}).gaps.count,0);
});

test('旧录制无跟踪字段时，即使完全静止也不猜测掉线，不跨空档合并闭眼',()=>{
  const rows=marked.map(({time})=>({time,pose:{blink:1,yaw:0}}));
  const report=reviewTake(fox(),rows,{limit:1});
  assert.equal(report.tracking,null);assert.deepEqual(report.closed,{count:2,ranges:[[0,.65]]});
  assert.deepEqual(report.peaks,{blink:[0,1]});
});

test('支持反向睁眼参数和单侧眼睛，指定自定义身体参数可另查',()=>{
  const model={rig:{parameters:{ParamEyeLOpen:{min:0,max:1,default:1},arm:{min:-1,max:1}}}};
  const rows=marked.map(({time,pose})=>({time,pose:{ParamEyeLOpen:1-pose.blink,arm:pose.yaw}}));
  const report=reviewTake(model,rows);
  assert.deepEqual(report.channels,['ParamEyeLOpen']);assert.equal(report.closed.count,2);
  assert.deepEqual(reviewTake(model,rows,{channels:['arm']}).peaks,{arm:[.25,-1]});
  assert.deepEqual(reviewTake(model,rows,{channels:'all'}).channels,['ParamEyeLOpen','arm']);
});

test('坏帧和无效筛查请求指出原录制的位置，包含局部裁切前的索引',()=>{
  for(const [key,bad,at] of [['time',5,''],['pose',{yaw:3},'.pose.yaw'],['tracking','bad','.tracking']]){
    const rows=structuredClone(marked);
    rows[9][key]=bad;
    assert.throws(()=>reviewTake(fox(),rows,{from:.3,to:.55}),{at:'take.frames[9]'+at});
  }
  for(const q of [{from:-1},{to:9},{channels:['a']},{channels:['yaw','yaw']},{gap:0},{limit:10},{only:'a'}])
    assert.throws(()=>reviewTake(fox(),marked,q));
  assert.throws(()=>reviewTake(fox(),marked,{from:.2,times:[.11]}),{at:'take.times[0]'});
});

function imported(){
  const model=fox();
  model.rig.parameters.arm={min:0,max:1};model.pose.arm=0;
  model.animation.tracks.arm=[[0,0],[1,1],[2,.1]];
  const session=documentSession(model);
  session.dispatch(prepareEdit(session,{performance:{recording:{frames:marked}}}).command);
  return session;
}

test('独立桥接层只更改指定区间的选中轨道，保留口型、手臂和正常眨眼，重开可撤销重做',()=>{
  const session=imported(),before=structuredClone(session.model);
  const {draft,result,command}=prepareEdit(session,repair);
  assert.deepEqual(session.model,before);
  assert.deepEqual(result.performance.repair,{id:'repair',from:.2,to:.55,channels:['yaw','blink'],keys:4,pendulums:['locks']});
  session.dispatch(command);
  const reopened=documentSession(JSON.parse(JSON.stringify(session.model)));
  const {animation}=reopened.model;
  assert.deepEqual(animation.clips.slice(0,-1),before.animation.clips);
  assert.deepEqual(animation.layers.slice(0,-1),before.animation.layers);
  assert.deepEqual(draft.model.animation,animation);
  for(let i=0;i<=200;i++){
    const t=i/100,a=sampleAuthoredMotion(before,t),b=sampleAuthoredMotion(reopened.model,t);
    if(t>.2&&t<.55){
      near(b.yaw,t);near(b.blink,0);
      delete a.yaw;delete b.yaw;delete a.blink;delete b.blink;
    }
    assert.deepEqual(b,a);
  }
  // The independent mouth and arm are preserved at runtime. A driven spring reacts to the new yaw.
  for(const t of [.15,.35,.56,.8,1,1.2,1.8]){
    const a=sampleMotion(before,t),b=sampleMotion(reopened.model,t);
    assert.equal(a.open,b.open);assert.equal(a.arm,b.arm);
    if(t===.56)assert.notEqual(a.hair1,b.hair1);
  }
  reopened.dispatch({op:'undo'});assert.deepEqual(reopened.model.animation,before.animation);
  reopened.dispatch({op:'redo'});assert.deepEqual(reopened.model.animation,animation);
});

test('修补转头可保留原发梢在两端和回程的惯性，重开后原片段不变',()=>{
  const session=imported(),before=structuredClone(session.model);
  const request={from:.2,to:.55,channels:['yaw'],drivePendulums:false};
  const {command,result}=prepareEdit(session,{performance:{repair:request}});
  assert.deepEqual(result.performance.repair,{...request,id:'repair',keys:2,pendulums:['locks']});
  session.dispatch(command);
  const current=documentSession(JSON.parse(JSON.stringify(session.model))).model;
  assert.deepEqual(current.animation.clips.slice(0,-1),before.animation.clips);
  for(const t of [.2,.35,.55,.56,.8]){
    const a=sampleMotion(before,t),b=sampleMotion(current,t);
    if(t===.35){
      near(a.yaw,-1);
      near(b.yaw,.35);
      a.yaw=b.yaw;
    }
    assert.deepEqual(b,a);
  }
});

test('目标修正按真实锚点进出，短段不产生重复中心键，可写标准表情或底层值',()=>{
  const session=imported(),before=session.model;
  for(const target of [{face:{blink:.3}},{values:{blink:.3}}]){
    const {draft,result}=prepareEdit(session,{performance:{repair:{...target,from:.3,to:.4}}});
    assert.equal(result.performance.repair.keys,3);
    for(const t of [.3,.4])assert.deepEqual(sampleMotion(draft.model,t),sampleMotion(before,t));
    near(sampleMotion(draft.model,.35).blink,.3);
    near(sampleMotion(draft.model,.325).blink,.65);
  }
  const {draft}=prepareEdit(session,{performance:{repair:{id:'patch',from:0,to:.6,values:{yaw:.15},transition:.05}}});
  for(const t of [.05,.2,.4,.55])near(sampleMotion(draft.model,t).yaw,.15);
});

test('拒绝越界、覆盖已存片段、混用两种修补方式或同批回编和返修',()=>{
  const s=imported(),before=structuredClone(s.model),base=repair.performance.repair;
  for(const bad of [{from:-1},{to:100},{to:.1},{id:'take'},{channels:[]},{channels:['arm','arm']},
     {channels:['xxx']},{channels:undefined,values:{open:2}},{values:{yaw:0}},{transition:.04},
     {channels:undefined,values:{open:0},transition:.22},{unexpected:1}]){
    assert.throws(()=>prepareEdit(s,{performance:{repair:{...base,...bad}}}),{at:'performance.repair'});
  }
  assert.throws(()=>prepareEdit(s,{performance:{repair:base,recording:{frames:marked}}}),/单独/);
  assert.deepEqual(s.model,before);
});

test('直接核对原始录制片段，全段、局部和修补后都按真实采样计算，指出改坏的最大误差',()=>{
  const session=imported();
  session.dispatch(prepareEdit(session,repair).command);
  const model=session.model;
  const {check}=reviewTake(model,marked,{check:{}});
  assert.deepEqual(check,{clip:'take',samples:60,tolerance:0,failed:0,maxError:0});
  const window={from:.3,to:.45,channels:['open'],check:{clip:'take',tolerance:.01}};
  assert.equal(reviewTake(model,marked,window).check.samples,4);
  const source=structuredClone(marked);
  source[7].pose.open=.41;
  assert.deepEqual(reviewTake(model,source,window).check,
    {clip:'take',samples:4,tolerance:.01,failed:1,maxError:.5,worst:{id:'open',at:.35}});
  assert.throws(()=>reviewTake(model,source,{check:{clip:'absent'}}),{at:'take.check.clip'});
  assert.throws(()=>reviewTake(model,source,{check:{tolerance:-1}}),{at:'take.check.tolerance'});
  assert.throws(()=>reviewTake(model,source,{from:.7,to:.8,check:{}}),/采样/);
});

test('裁切和压键的录制仍可以同一范围回查，无法对齐的时间轴拒绝比较',()=>{
  const session=documentSession(fox());
  const recording={frames:marked,id:'line',channels:['yaw','open'],from:.22,to:1,start:.3,tolerance:.04};
  const {model}=prepareEdit(session,{performance:{recording}}).draft;
  const query={from:.22,to:1,check:{clip:'line',tolerance:.04}};
  const {check,channels,frames}=reviewTake(model,marked,query);
  const shortened=reviewTake(model,marked,{from:.22,to:1,brief:true});
  assert.equal(shortened.clipDuration,model.animation.clips.find(c=>c.id==='line').duration);
  assert.deepEqual(channels,['yaw','open']);
  assert.equal(check.samples,frames*2);assert.equal(check.failed,0);assert.ok(check.maxError<=.04);
  assert.throws(()=>reviewTake(model,marked,{check:query.check}),/时长/);
  assert.throws(()=>reviewTake(model,marked,{...query,channels:['blink']}),/参数/);
});

test('短回执沿用采样表格约定，核对原录制不重复返回所有通道',()=>{
  const session=imported(),model=session.model;
  const params={times:[.31,.36],channels:['open','yaw']};
  const short=reviewTake(model,marked,{...params,brief:true});
  assert.deepEqual(short,{columns:['seconds','open','yaw'],rows:[[.3,.85,-1],[.35,.91,-1]]});
  const {check}=reviewTake(model,marked,{check:{}});
  assert.deepEqual(reviewTake(model,marked,{check:{},brief:true}),{check});
  const combined=reviewTake(model,marked,{...params,check:{},brief:true});
  assert.deepEqual(combined,{...short,check:{...check,samples:40}});
  const summary=reviewTake(model,marked,{brief:true});
  assert.ok(!summary.peaks&&!summary.channels&&summary.tracking.missing.count===1);
  assert.throws(()=>reviewTake(model,marked,{brief:1}),/brief/);
});

test('按场记回填末端时容许纳秒内的浮点误差，输出层不能越过主轴',()=>{
  const s=imported(),duration=s.model.animation.duration;
  const r={from:duration-.2,to:duration+1e-10,values:{blink:.5}};
  const {draft}=prepareEdit(s,{performance:{repair:r}});
  assert.equal(draft.model.animation.layers.at(-1).end,duration);
  assert.deepEqual(sampleMotion(s.model,duration),sampleMotion(draft.model,duration));
  assert.throws(()=>prepareEdit(s,{performance:{repair:{...r,transition:null}}}),/transition/);
});

test('源驱动目标不能被无效修补层覆盖',()=>{
  const model=fox();
  model.rig.parameters.follow={min:0,max:1};model.pose.follow=0;
  model.rig.parameterDrivers=[{source:'yaw',target:'follow',keys:[[-1,0],[1,1]]}];
  const session=documentSession(model);
  const target={from:.1,to:.2,values:{follow:.1}};
  assert.throws(()=>prepareEdit(session,{performance:{repair:target}}),/yaw/);
});
