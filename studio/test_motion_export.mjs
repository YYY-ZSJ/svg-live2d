import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareEdit} from './ai-task.mjs';
import {documentSession} from './model.mjs';
import {blankProject} from './project-settings.mjs';
import {sampleAuthoredMotion,sampleMotion} from './motion-runtime.mjs';
import {exportParameterMotion} from './motion-export.mjs';

const roundTrip=value=>JSON.parse(JSON.stringify(value));
function project(count=2,duration=1){
  const m=blankProject('参数曲线试件',100,100);
  for(let i=0;i<count;i++){
    m.rig.parameters['p'+i]={min:-16,max:16};
    m.pose['p'+i]=0;
  }
  m.animation.duration=duration;
  return m;
}

function layer(model,tracks,options={}){
  const session=documentSession(model);
  session.dispatch({op:'motion-clip',id:'sample',duration:model.animation.duration,tracks,baked:true});
  session.dispatch({op:'motion-layer',id:'overlay',clip:'sample',...options});
  return model;
}

function reopen(model,{data,report}){
  const session=documentSession(roundTrip(model)),before=structuredClone(session.model.animation);
  const timeline={reset:true,duration:report.duration,loop:report.loop};
  session.dispatch(prepareEdit(session,{timeline,keys:{from:roundTrip(data)}}).command);
  const saved=documentSession(roundTrip(session.model));
  const check=()=>{
    const a=saved.model.animation;
    assert.equal(a.duration,data.animation.duration);assert.equal(a.loop,data.animation.loop);
    assert.deepEqual(a.tracks,data.animation.tracks);assert(!a.layers?.length);
  };
  check();
  saved.dispatch({op:'undo'});assert.deepEqual(saved.model.animation,before);
  saved.dispatch({op:'redo'});check();
  return saved.model;
}

function compare(source,target,ids,times,tolerance){
  for(const t of times){
    const a=sampleAuthoredMotion(source,t),b=sampleAuthoredMotion(target,t);
    for(const id of ids)assert.ok(Math.abs(a[id]-b[id])<=tolerance,id+' 在 '+t+' 秒发生偏差 '+(a[id]-b[id]));
  }
}

test('主轴保留非零首键、曲线和原时钟，导出对象与打开的文档相互独立',()=>{
  const m=project(2,.1+.2);
  m.animation.loop=false;
  m.animation.tracks={p0:[[.05,-2,[.1,0,.78,1]],[.1,4,'step'],[.2,-1,'inverseStep'],[m.animation.duration,3]],p1:[[.12,2]]};
  const original=structuredClone(m),out=exportParameterMotion(m);
  assert.deepEqual(out.data,{animation:m.animation});
  assert.deepEqual(out.report,{duration:.1+.2,loop:false,channels:2,keys:5,copied:2,baked:0,
    samples:0,checks:0,maxError:0,tolerance:.0001,losses:[]});
  const target=documentSession(project());
  const merged=prepareEdit(target,{keys:{from:roundTrip(out.data)}}).draft.model;
  assert.equal(merged.animation.duration,1);assert.notEqual(merged.animation.loop,false);
  const done=reopen(target.model,out);
  assert.equal(done.animation.duration,.1+.2);
  out.data.animation.tracks.p0[0][2][0]=.5;
  assert.deepEqual(m,original);
});

test('原生录制与五轨局部返修走同一导出和重开，其他轨逐键不变',()=>{
  const session=documentSession(project(8)),ids=Object.keys(session.model.pose);
  const frames=[9,9.125,9.25,9.5,9.75,9.875,10.1].map((time,i)=>({time,
    pose:Object.fromEntries(ids.map((id,k)=>[id,(k+1)*(.1+i*.01)+(i===3?1:0)]))}));
  const duration=frames.at(-1).time-frames[0].time;
  const timeline={reset:true,duration,loop:false};
  const recording={frames,channels:'all',tolerance:.0001};
  session.dispatch(prepareEdit(session,{timeline,performance:{recording}}).command);
  const raw=exportParameterMotion(session.model);
  assert.deepEqual(raw.data.animation.tracks,session.model.animation.clips[0].tracks);
  assert.equal(raw.report.copied,8);assert.equal(raw.report.samples,0);
  const repair={from:.25,to:.75,channels:ids.slice(0,5)};
  session.dispatch(prepareEdit(session,{performance:{repair}}).command);
  const before=structuredClone(session.model),out=exportParameterMotion(session.model);
  assert.equal(out.report.copied,3);assert.equal(out.report.baked,5);assert.equal(out.report.spliced,5);
  assert(out.report.samples>0&&out.report.checks>out.report.samples&&out.report.maxError<=out.report.tolerance);
  for(const id of ids.slice(5))assert.deepEqual(out.data.animation.tracks[id],raw.data.animation.tracks[id]);
  const loaded=reopen(session.model,out);
  const times=[...frames.map(f=>f.time-frames[0].time),...Array.from({length:513},(_,i)=>duration*i/512)];
  compare(session.model,loaded,ids,times,out.report.tolerance);
  const unspecialized=structuredClone(session.model);
  unspecialized.animation.clips.at(-1).baked=false;
  const dense=exportParameterMotion(unspecialized);
  assert.equal(dense.report.spliced,undefined);
  compare(loaded,reopen(unspecialized,dense),ids,times,dense.report.tolerance);
  assert.deepEqual(session.model,before);
  session.dispatch({op:'motion-layer',id:'repair',drivePendulums:false});
  const isolated=exportParameterMotion(session.model);
  assert.deepEqual(isolated.data,out.data);
  assert.match(isolated.report.losses.at(-1),/repair.*drivePendulums:false/);
});

test('合层提示原摆链输入会丢失，直接复制和选轨都不改动作数据',()=>{
  const m=project(3);
  m.rig.pendulums=[{id:'locks',input:'p0',segments:[{output:'p1',frequency:2,damping:.7,gain:1}]}];
  m.animation.tracks.p2=[[0,1]];
  layer(m,{p0:[[0,4]]},{drivePendulums:false});
  const normal=structuredClone(m);
  delete normal.animation.layers[0].drivePendulums;
  const out=exportParameterMotion(m),prior=exportParameterMotion(normal);
  assert.deepEqual(out.data,prior.data);
  assert.equal(out.report.copied,2);
  assert.equal(out.report.losses.length,prior.report.losses.length+1);
  assert.match(out.report.losses.at(-1),/overlay.*drivePendulums:false.*摆链.*带混合层的工程/);
  assert.equal(sampleMotion(m,.5).p1,0);
  assert.equal(sampleMotion(reopen(m,out),.5).p1,4);
  const unrelated={channels:['p2']};
  assert.deepEqual(exportParameterMotion(m,unrelated),exportParameterMotion(normal,unrelated));
});

test('多个实例只提示有权重的启用层，层名过长或数量过多仍可定位',()=>{
  const m=layer(project(),{p0:[[0,1]]},{drivePendulums:false,weight:.5});
  const s=documentSession(m);
  for(const [id,extra] of [['off',{enabled:false}],['zero',{weight:0}],['长'.repeat(256),{}],['third',{}],['fourth',{}]]){
    s.dispatch({op:'motion-layer',id,clip:'sample',drivePendulums:false,weight:.5,...extra});
  }
  const {report}=exportParameterMotion(m,{channels:['p0']});
  assert.equal(report.baked,1);
  assert.equal(report.losses.length,1);
  assert.match(report.losses[0],/overlay.*第 ?4 ?层.*共 ?4 ?层.*drivePendulums:false/);
  assert.doesNotMatch(report.losses[0],/off|zero|fourth/);
  assert(report.losses[0].length<200);
});

test('仅选指定活动轨，忽略零权重与停用层，拒绝空动作、未知选项和任一未命中通道',()=>{
  const m=layer(project(4),{p0:[[0,2]],p1:[[0,1]]});
  m.animation.tracks.p2=[[.5,1]];
  const selected=exportParameterMotion(m,{channels:['p2','p0']});
  assert.deepEqual(Object.keys(selected.data.animation.tracks),['p2','p0']);
  assert.equal(selected.report.channels,2);
  const bad=(options,at)=>assert.throws(()=>exportParameterMotion(m,options),e=>e.at===at&&!!e.hint);
  for(const channels of [[],null,true,['p0','p0'],[3],['p1','p3'],['p1','missing'],['toString']])
    bad({channels},'motion.channels');
  for(const tolerance of [0,-1,Infinity,NaN,null,'1'])bad({tolerance},'motion.tolerance');
  bad(null,'motion');bad({unknown:1},'motion.unknown');
  m.animation.layers[0].weight=0;
  assert.deepEqual(exportParameterMotion(m).data.animation.tracks,m.animation.tracks);
  m.animation.layers[0].weight=1;m.animation.layers[0].enabled=false;
  bad({channels:['p0']},'motion.channels');
  m.animation.tracks={};bad({},'motion.channels');
});

test('反放、循环、叠加、淡入淡出及阶跃按原片段时钟核对',()=>{
  const m=project();
  m.animation.tracks.p0=[[0,-1,[.15,0,.86,1]],[.4,2,'step'],[1,4]];
  layer(m,{p0:[[0,3,'linear'],[.25,1,'step'],[.5,-1,'inverseStep'],[1,-.5]]},
    {offset:1,rate:-2,loop:true,mode:'add',weight:.5,fadeIn:.125,fadeOut:.125});
  const out=exportParameterMotion(m),target=reopen(m,out);
  assert.equal(out.report.baked,1);
  const times=Array.from({length:2001},(_,i)=>i/2000);
  for(const t of [.25,.375,.4,.5,.75,.875])times.push(t-1e-8,t+1e-8);
  times.push(.2499999999990463,.24999999999999994,.24999999999999997,.25000000000000006);
  compare(m,target,['p0'],times,out.report.tolerance);
});

test('单精度的实际切换时刻与循环值端点不被直接复制捷径覆盖',()=>{
  const m=project();
  m.rig.parameters.p0.timePrecision='float32';
  layer(m,{p0:[[0,0,'step'],[.7,1],[1,1]]},{weight:.5});
  const f=Math.fround(.7);
  compare(m,reopen(m,exportParameterMotion(m)),['p0'],[f-1e-8,f,.7,f+1e-8],1e-9);
  const cycle=project(1);
  cycle.rig.parameters.p0.repeat=true;cycle.pose.p0=-16;
  layer(cycle,{p0:[[0,16],[1,16]]});
  const out=exportParameterMotion(cycle);
  assert.equal(out.report.baked,1);
  compare(cycle,reopen(cycle,out),['p0'],[0,.25,1],1e-9);
});

test('反向阶跃保持原时钟上数个相邻时刻的同值平台',()=>{
  const m=layer(project(1),{p0:[[0,0,'step'],[.88,1],[1,1]]},{offset:1,rate:-1});
  const times=[.12,.12000000000000001,.12000000000000002,.12000000000000004,.12000000000000005];
  const target=reopen(m,exportParameterMotion(m));
  assert.deepEqual(times.map(t=>sampleAuthoredMotion(target,t).p0),[1,1,1,1,0]);
  compare(m,target,['p0'],times,0);
});

test('夹断与淡变拐点落在常规采样之间，显式核对拐点及两侧',()=>{
  const t=.500125,times=[t-.00001,t-1e-10,t,t+1e-10,t+.00001];
  for(const sign of [-1,1]){
    const m=project(1);
    m.rig.parameters.p0={min:-1,max:1};
    m.animation.tracks.p0=[[0,0,'linear'],[1,sign]];
    layer(m,{p0:[[0,sign*(1-t)]]},{mode:'add'});
    const out=exportParameterMotion(m);
    compare(m,reopen(m,out),['p0'],times,out.report.tolerance);
  }
  const fade=layer(project(1),{p0:[[0,.5]]},{fadeIn:t});
  const out=exportParameterMotion(fade);
  compare(fade,reopen(fade,out),['p0'],times,out.report.tolerance);
});

test('短于保护区间的淡入淡出可在双精度回读，单精度不能区分时拒写',()=>{
  const d=1e-8;
  const m=layer(project(1),{p0:[[0,.5]]},{fadeIn:d,fadeOut:d});
  const out=exportParameterMotion(m),loaded=reopen(m,out);
  compare(m,loaded,['p0'],[0,d/2,d,.5,1-d,1-d/2,1],1e-8);
  m.rig.parameters.p0.timePrecision='float32';
  const before=structuredClone(m);
  assert.throws(()=>exportParameterMotion(m),e=>e.at==='motion.tolerance'&&e.message.includes('0.99999999'));
  assert.deepEqual(m,before);
});

test('主轴终点前的合法亚帧空隙不能被当作全段覆盖',()=>{
  const end=1-1e-12;
  const m=layer(project(1),{p0:[[0,1,'linear'],[1,1]]},{end});
  const out=exportParameterMotion(m);
  assert.equal(out.report.copied,0);
  compare(m,reopen(m,out),['p0'],[end-1e-13,end,end+1e-13,1],1e-12);
});

test('选取带独立关联曲线的参数仍保留搭档、模型效果与阶跃',()=>{
  const m=layer(project(),{p0:[[0,1,'linear'],[1,3]],p1:[[0,1],[1,1]]});
  const rule={mode:'override',origin:0,gain:1};
  m.animation.clips[0].mix={fadeIn:0,fadeOut:0,loop:false,
    channels:{p0:{...rule,effect:'level',partner:{...rule,keys:[[0,1,'linear'],[1,2]]}},p1:{...rule,effect:'other'}},
    effects:{level:[[0,0,'step'],[.375,.5]],other:[[0,0],[.23,1],[1,0]]}};
  const out=exportParameterMotion(m,{channels:['p0']});
  assert.deepEqual(Object.keys(out.data.animation.tracks),['p0']);
  assert.equal(out.report.baked,1);
  compare(m,reopen(m,out),['p0'],[0,.125,.375-1e-8,.375,.5,.875,1],out.report.tolerance);
});

test('只导出驱动前的键，属性、事件与驱动明确提示，文件不带素材、事件或历史',()=>{
  const m=project();
  m.rig.parameterDrivers=[{source:'p0',target:'p1',keys:[[-16,-8],[16,8]]}];
  m.rig.bones=[{id:'bar',parent:null,x:0,y:0,angle:0,length:10}];
  m.animation.propertyTracks=[{id:'angle',kind:'bone',target:'bar',channel:'angle',keys:[[0,0],[1,10]]}];
  m.animation.events=[{id:'tick',name:'内部事件',time:.5,payload:{value:17}}];
  m.animation.tracks.p0=[[0,-4],[1,2]];
  const out=exportParameterMotion(m),target=reopen(m,out);
  assert.deepEqual(out.data,{animation:{duration:1,loop:true,tracks:m.animation.tracks}});
  assert.equal(out.report.losses.length,3);
  assert.deepEqual(sampleMotion(m,.25),sampleMotion(target,.25));
  assert.throws(()=>exportParameterMotion(m,{channels:['p1']}),/没有主轴或活动层/);
});

test('长录制局部修补只替换选区内的键，两个端点内外和全长均可重开复核',()=>{
  const m=project(7,600),ids=Object.keys(m.pose),channels=ids.slice(0,5);
  const tracks=Object.fromEntries(ids.map((id,k)=>[id,Array.from({length:301},(_,i)=>
    [i*2,Math.sin(i*.5)+k+(i===150?3:0),'linear'])]));
  const s=documentSession(layer(m,tracks));
  const from=299.625,to=300.25;
  const repair={from,to,channels};
  s.dispatch(prepareEdit(s,{performance:{repair}}).command);
  const source=structuredClone(m),out=exportParameterMotion(m);
  assert.equal(out.report.spliced,5);assert.equal(out.report.copied,2);
  assert(out.report.samples<128&&out.report.checks<1024);
  const outside=keys=>keys.filter(([t])=>t<from||t>to);
  for(const id of ids)assert.deepEqual(outside(out.data.animation.tracks[id]),outside(tracks[id]));
  assert.deepEqual(m,source);
  const times=Array.from({length:2401},(_,i)=>i/4);
  const ulp=Number.EPSILON*256;
  for(const t of [from,to])times.push(t-ulp,t,t+ulp,t-1e-6,t+1e-6);
  compare(m,reopen(m,out),ids,times,1e-10);
  // A deliberate jump must not be smoothed to fit the long recording's sample budget.
  m.animation.clips.at(-1).tracks.p0[0][1]+=.001;
  const broken=structuredClone(m);
  assert.throws(()=>exportParameterMotion(m,{tolerance:.1}),e=>e.at==='motion'&&/采样/.test(e.message));
  assert.deepEqual(m,broken);
  assert.equal(exportParameterMotion(m,{channels:['p1']}).report.spliced,1);
});

test('先后顺序不同的相邻修补共享一个接缝，叠放的片段回到完整合层',()=>{
  const m=project(1);
  m.animation.tracks.p0=[[0,0,'linear'],[.5,3,'linear'],[1,1,'linear']];
  const s=documentSession(m);
  function repair(id,from,to,value){
    const repair={id,from,to,values:{p0:value},transition:.035};
    s.dispatch(prepareEdit(s,{performance:{repair}}).command);
  }
  repair('later',.5,.875,2);repair('earlier',.125,.5,-1);
  const out=exportParameterMotion(m);
  assert.equal(out.report.spliced,1);
  assert.equal(out.data.animation.tracks.p0.filter(([t])=>t===.5).length,1);
  const times=Array.from({length:1001},(_,i)=>i/1000);
  compare(m,reopen(m,out),['p0'],times,1e-10);
  repair('overlap',.25,.75,4);
  const mixed=exportParameterMotion(m);
  assert.equal(mixed.report.spliced,undefined);
  compare(m,reopen(m,mixed),['p0'],times,mixed.report.tolerance);
});

test('长录制可直接保留，不相关混合层不消耗选定轨道的采样预算',()=>{
  const m=layer(project(2,600),{p0:[[0,0,'linear'],[600,1]]});
  const raw=exportParameterMotion(m);
  assert.equal(raw.report.samples,0);assert.equal(raw.report.copied,1);
  m.animation.tracks.p1=[[0,0],[600,1]];
  m.animation.layers[0].weight=.5;
  assert.equal(exportParameterMotion(m,{channels:['p1']}).report.samples,0);
  assert.throws(()=>exportParameterMotion(m),e=>e.at==='motion'&&!!e.hint&&/采样/.test(e.message));
});
