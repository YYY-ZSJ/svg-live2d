import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareEdit} from './ai-task.mjs';
import {documentSession} from './model.mjs';
import {exportParameterMotion} from './motion-export.mjs';
import {sampleAuthoredMotion} from './motion-runtime.mjs';
import {blankProject} from './project-settings.mjs';
import {reviewTake} from './take-review.mjs';

const saved=x=>JSON.parse(JSON.stringify(x));

function take(){
  const model=blankProject('眼睑与转头',100,100);
  for(const id of ['blinkL','blinkR','open','yaw']){
    model.rig.parameters[id]={min:id==='yaw'?-1:0,max:1};
    model.pose[id]=0;
  }
  const frames=[0,0,.45,.85,1,1,1,1,1,.85,.45,0,0,0,0,0].map((v,i)=>({
    time:100+i/30+.001*Math.sin(i),
    pose:{blinkL:i===6?0:v,blinkR:i===12 ? .94 : v,open:i===2 ? .02 : .86,yaw:(i-7)/9}
  }));
  frames[0].tracking='tracked';
  return {model,frames};
}

test('合并闭眼场记看不出一只眼的错帧。显式筛查列出真错帧和刻意节拍，不改录制',()=>{
  const {model,frames}=take(),original=structuredClone(frames),clean=structuredClone(frames);
  clean[6].pose.blinkL=1;
  const summary=reviewTake(model,frames);
  assert.deepEqual(summary,reviewTake(model,clean));
  assert.ok(!('spikes' in summary));
  const q={spikes:.5,brief:true};
  const {spikes}=reviewTake(model,frames,q);
  assert.equal(spikes.count,3);assert.match(spikes.hint,/复核.*刻意/);
  assert.deepEqual(spikes.items.map(x=>x.id),['blinkL','blinkR']);
  const t=i=>frames[i].time-frames[0].time;
  assert.deepEqual(spikes.items[0],{id:'blinkL',at:t(6),anchors:[t(5),t(7)],values:[1,0,1]});
  assert.deepEqual(reviewTake(model,frames,{...q,limit:3}).spikes.items[2],
    {id:'open',at:t(2),anchors:[t(1),t(3)],values:[.86,.02,.86]});
  const one=reviewTake(model,frames,{...q,channels:['open'],times:[t(2)]});
  assert.equal(one.spikes.count,1);
  assert.deepEqual(one.columns,['seconds','open']);assert.equal(one.rows[0][1],.02);
  assert.deepEqual(frames,original);
});

test('按参数量程比较两侧，支持反向睁眼、不同量程与循环角，等强时按时刻和查询顺序',()=>{
  const model={rig:{parameters:{ParamEyeLOpen:{min:0,max:1,default:1},arm:{min:-100,max:100},
    turn:{min:-180,max:180,repeat:true},ramp:{min:0,max:1}}}};
  const rows=[1,.5,1,1,.5,1].map((v,i)=>({time:i/30,
    pose:{ParamEyeLOpen:v,arm:200*v-100,turn:v===1?179:-179,ramp:Math.min(i/2,1)}}));
  const q={channels:['arm','turn','ParamEyeLOpen','ramp'],spikes:.5,limit:3};
  const {spikes}=reviewTake(model,rows,q);
  assert.match(spikes.hint,/未记录/);assert.equal(spikes.count,4);
  assert.deepEqual(spikes.items.map(x=>[x.id,x.at]),[['arm',1/30],['ParamEyeLOpen',1/30],['arm',4/30]]);
  assert.equal(reviewTake(model,rows,{...q,spikes:.51}).spikes.count,0);
  rows[0].pose.arm=20;
  assert.equal(reviewTake(model,rows,{...q,channels:['arm']}).spikes.count,1);
});

test('十进制半量程边界不漏报，略低于阈值和完全静止的样本不命中',()=>{
  const {model}=take();
  function count(value,spikes=.5){
    const rows=[.2,value,.2].map((blinkL,i)=>({time:i/30,pose:{blinkL}}));
    return reviewTake(model,rows,{spikes}).spikes.count;
  }
  assert.equal(count(.7),1);assert.equal(count(.7-1e-12),0);
  assert.equal(count(.2,Number.MIN_VALUE),0);
});

test('不跨选区、采样空档或失跟取锚点，局部继承前面的跟踪状态',()=>{
  const {model,frames}=take(),q={spikes:1,channels:['blinkL'],from:.14,to:.25};
  const count=(rows,extra)=>reviewTake(model,rows,{...q,...extra}).spikes.count;
  assert.equal(count(frames),1);
  for(const extra of [{from:.18},{to:.21},{gap:.031},{from:.211,to:.216}])assert.equal(count(frames,extra),0);
  for(const state of ['waiting','idle','calibrating','missing']){
    for(const index of [4,5,6,7]){
      const copy=structuredClone(frames);
      copy[index].tracking=state;copy[Math.max(index+1,6)].tracking='tracked';
      assert.equal(count(copy),0);
    }
  }
  for(const spikes of [0,-1,1.01,NaN,Infinity,true,null,{}])
    assert.throws(()=>count(frames,{spikes}),{at:'take.spikes'});
  assert.throws(()=>count(frames,{channels:[]}),{at:'take.channels'});
});

function recorded(){
  const {model,frames}=take(),s=documentSession(model);
  const duration=frames.at(-1).time-frames[0].time;
  const timeline={duration,reset:true,loop:false};
  s.dispatch(prepareEdit(s,{timeline,performance:{recording:{frames}}}).command);
  const q={spikes:.5,channels:['blinkL'],check:{},brief:true};
  const {spikes,check}=saved(reviewTake(s.model,frames,q));
  assert.equal(check.failed,0);
  return {s,duration,frames,...spikes.items[0]};
}

test('复核后仅桥接左眼，完整精度锚点保留前后原键，动作导出、复开、撤销与重做一致',()=>{
  const {s,frames,at,id,anchors:[from,to]}=recorded(),base=structuredClone(s.model.animation);
  const {blinkL,yaw}=sampleAuthoredMotion(s.model,at);
  assert.equal(blinkL,0);
  const request=channels=>({performance:{repair:{from,to,channels}},expect:[{at,values:{blinkL:1,yaw}}]});
  assert.throws(()=>prepareEdit(s,request([id,'yaw'])),{at:'expect[0].values.yaw'});
  assert.deepEqual(s.model.animation,base);
  const {command}=prepareEdit(s,request([id]));
  s.dispatch(command);
  const reopened=documentSession(saved(s.model)),fixed=reopened.model;
  assert.equal(sampleAuthoredMotion(fixed,at).blinkL,1);
  assert.deepEqual(fixed.animation.clips[0],base.clips[0]);
  assert.equal(reviewTake(fixed,frames,{check:{}}).check.failed,0);
  const {data,report}=exportParameterMotion(fixed);
  assert.equal(report.spliced,1);assert.equal(report.copied,3);
  const tracks=base.clips[0].tracks;
  for(const channel of ['blinkR','open','yaw'])assert.deepEqual(data.animation.tracks[channel],tracks[channel]);
  assert.deepEqual(data.animation.tracks.blinkL,tracks.blinkL.filter(([t])=>t!==at));
  reopened.dispatch({op:'undo'});assert.deepEqual(reopened.model.animation,base);
  reopened.dispatch({op:'redo'});assert.deepEqual(reopened.model.animation,s.model.animation);
});

test('反放时按录制首帧报候选，翻转两侧锚点后只修主轴中对应的错帧',()=>{
  const {s,duration,at,id,anchors:[a,b]}=recorded();
  s.dispatch({op:'motion-layer',id:'take',rate:-1,offset:duration});
  const before=saved(s.model),center=duration-at;
  assert.ok(sampleAuthoredMotion(before,center).blinkL<1e-10);
  const repair={from:duration-b,to:duration-a,channels:[id]};
  s.dispatch(prepareEdit(s,{performance:{repair}}).command);
  assert.ok(sampleAuthoredMotion(s.model,center).blinkL>1-1e-10);
  for(const t of [0,at,repair.from,repair.to,duration])
    assert.deepEqual(sampleAuthoredMotion(s.model,t),sampleAuthoredMotion(before,t));
  const motion=exportParameterMotion(s.model);
  const target=prepareEdit(s,{timeline:{reset:true,fromKeys:true},keys:{from:saved(motion.data)}}).draft.model;
  for(const t of [at,center,repair.from,repair.to,duration]){
    const a=sampleAuthoredMotion(s.model,t),b=sampleAuthoredMotion(target,t);
    for(const channel of Object.keys(a))assert.ok(Math.abs(a[channel]-b[channel])<=motion.report.tolerance);
  }
});
