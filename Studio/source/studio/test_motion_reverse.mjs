import test from 'node:test';
import assert from 'node:assert/strict';
import {documentSession} from './model.mjs';
import {blankProject} from './project-settings.mjs';
import {prepareEdit} from './ai-task.mjs';
import {sampleAuthoredMotion} from './motion-runtime.mjs';
import {exportParameterMotion} from './motion-export.mjs';
import {crossing,neighbor64} from './bake-grid.mjs';

const saved=m=>JSON.parse(JSON.stringify(m));
function take(keys,{duration=600,reverse=true}={}){
  const m=blankProject('反放回读',100,100);
  m.animation.duration=duration;m.animation.loop=false;
  m.rig.parameters.blinkL={min:0,max:1};m.pose.blinkL=0;
  const session=documentSession(m);
  session.dispatch({op:'motion-clip',id:'take',duration,baked:true,tracks:{blinkL:keys},
    events:[{id:'start',name:'起点',time:0,payload:{}}]});
  session.dispatch({op:'motion-layer',id:'take',clip:'take',offset:reverse?duration:0,rate:reverse?-1:1});
  return session;
}

function fix(session,from,to){
  const repair={from,to,channels:['blinkL']};
  session.dispatch(prepareEdit(session,{performance:{repair}}).command);
}

const value=(m,t)=>sampleAuthoredMotion(m,t).blinkL;
function replay(session,out,tolerance=1e-8){
  const {data,report}=saved(out);
  const target=prepareEdit(session,{timeline:{reset:true,fromKeys:true},keys:{from:data}}).draft.model;
  const opened=documentSession(saved(target)).model;
  const times=Array.from({length:301},(_,i)=>report.duration*i/300);
  for(const [t] of data.animation.tracks.blinkL){
    if(t>0)times.push(neighbor64(t,-1));
    times.push(t);
    if(t<report.duration)times.push(neighbor64(t,1));
  }
  for(const t of times)assert.ok(Math.abs(value(session.model,t)-value(opened,t))<=tolerance,'时刻 '+t);
  return opened;
}

test('长轨整段反排保留首末静止、平滑和贝塞尔手柄，起点事件单列损失',()=>{
  const curve=[.25,.125,.875,1.25];
  const s=take([[.125,.2,curve],[11,.5,'smooth'],[598.1,.9,'linear'],[599.5,.3]]);
  const before=structuredClone(s.model),out=exportParameterMotion(s.model);
  const keys=out.data.animation.tracks.blinkL;
  assert.deepEqual(keys,[[.5,.3,'linear'],[600-598.1,.9,'smooth'],[589,.5,[.125,-.25,.75,.875]],[599.875,.2]]);
  assert.equal(out.report.reversed,1);assert.equal(out.report.spliced,undefined);
  assert.deepEqual(out.report.losses,['不含时间轴事件']);
  assert.equal(out.data.animation.events,undefined);
  replay(s,out);
  keys[2][2][0]=.75;
  assert.deepEqual(s.model,before);
});

test('定向阶跃在非二进制小数处保留瞬时平台和开头的同值区间',()=>{
  for(const keys of [[[0,0,'step'],[.88,.25,'inverseStep'],[1,1]],[[0,.1,'step'],[1,.9]],[[0,.2,'inverseStep'],[1,.8]]]){
    const s=take(keys,{duration:1}),out=exportParameterMotion(s.model);
    assert.equal(out.report.reversed,1);
    assert.ok(out.report.maxError<=Number.EPSILON);
    const opened=replay(s,out,out.report.maxError);
    if(keys.length===3){
      const times=[.12,.12000000000000001,.12000000000000002,.12000000000000004,.12000000000000005];
      assert.deepEqual(times.map(t=>value(opened,t)),[.25,.25,.25,.25,0]);
      assert.equal(out.report.keys,4);
    }
  }
  const skipped=take([[0,0,'step'],[.2,1,'inverseStep'],[600,0]]);
  assert.throws(()=>exportParameterMotion(skipped.model),/65534/);
});

test('极陡曲线的误差可藏在时钟平台远端，端点和内部竖切线都要按实测限差',()=>{
  for(const [curve,local] of [[[0,1,0,1],599.999],[[1,0,0,1],599.9995]]){
    const s=take([[0,0,'linear'],[599.999,0,curve],[600,1]]);
    const edge=crossing(0,600,t=>600-t>local);
    const out=exportParameterMotion(s.model,{tolerance:.002});
    assert.equal(out.report.reversed,1);
    const restored=replay(s,out,.002);
    const drift=Math.abs(value(s.model,edge)-value(restored,edge));
    assert.ok(drift>.0001&&drift<=out.report.maxError);
    assert.throws(()=>exportParameterMotion(s.model),e=>/65534/.test(e.message)&&/blinkL 反排在 .* 秒的误差/.test(e.hint));
  }
});

function handCurves(){
  return [[0,0,'step'],[1,.2,[.34,.6,.89,.9]],[14.9,1,'linear'],[15,0,'linear'],
    [15.1,1,[.24,.2,.89,.75]],[17,.4,'step'],[584.3,1,'inverseStep'],[600,.3]];
}

test('正反放均可按原键桥接，保留切口外和右端的手修插值，非线性段内切割仍拒写',()=>{
  for(const reverse of [false,true]){
    const s=take(handCurves(),{reverse}),at=t=>reverse?600-t:t;
    const span=(a,b)=>reverse?[at(b),at(a)]:[a,b];
    const original=exportParameterMotion(s.model).data.animation.tracks.blinkL;
    fix(s,...span(14.9,15.1));
    const out=exportParameterMotion(s.model);
    assert.equal(out.report.spliced,1);assert.equal(out.report.reversed,reverse?1:undefined);
    assert.deepEqual(out.data.animation.tracks.blinkL,original.filter(([t])=>t!==at(15)));
    assert.ok(value(replay(s,out),at(15))>1-1e-8);
    for(const interval of [span(14.8,15.1),span(14.9,15.2)]){
      const unsafe=take(handCurves(),{reverse});
      fix(unsafe,...interval);
      assert.throws(()=>exportParameterMotion(unsafe.model),/65534/);
    }
  }
});

test('线性段内部桥接按实际反放时钟核对，刻意的接缝跳变不能借宽误差混过',()=>{
  const s=take([[0,0,'linear'],[.2,.2,'linear'],[.225,.98,'linear'],[.245,.24,'linear'],[600,.4]]);
  fix(s,600-.231,600-.218);
  const out=exportParameterMotion(s.model);
  assert.equal(out.report.spliced,1);assert.equal(out.report.reversed,1);
  replay(s,out,1e-10);
  s.model.animation.clips.at(-1).tracks.blinkL[0][1]+=.001;
  assert.throws(()=>exportParameterMotion(s.model,{tolerance:.1}),/65534/);
});

test('错位、循环、淡变、单精度、键时钟合并、误差或探针超预算时保留拒写兜底',()=>{
  const s=take([[0,0,'linear'],[600,1]]),m=s.model;
  for(const change of [{offset:599.9},{rate:-.99},{loop:true},{fadeIn:.25},{weight:.5},{end:600-1e-10}]){
    const other=saved(m);
    Object.assign(other.animation.layers[0],change);
    assert.throws(()=>exportParameterMotion(other),/65534/);
  }
  for(const change of [{timePrecision:'float32'},{repeat:true}]){
    const other=saved(m);
    Object.assign(other.rig.parameters.blinkL,change);
    assert.throws(()=>exportParameterMotion(other),/65534/);
  }
  const collapsed=take([[0,0,'linear'],[1e-15,1,'linear'],[600,0]]);
  assert.throws(()=>exportParameterMotion(collapsed.model),/65534/);
  assert.throws(()=>exportParameterMotion(take(handCurves()).model,{tolerance:1e-16}),/65534/);
  m.animation.clips[0].tracks.blinkL=Array.from({length:65535},(_,i)=>[600*i/65534,i%2,'linear']);
  assert.throws(()=>exportParameterMotion(m),/65534/);
});
