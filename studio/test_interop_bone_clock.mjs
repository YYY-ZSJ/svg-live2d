import assert from 'node:assert/strict';
import test from 'node:test';
import {neighbor32} from './interop-spine-tracks.mjs';
import {line,tail,follower,wideScale,belt} from './test_interop_arm_fixture.mjs';
import {documentSession} from './model.mjs';
import {blankProject} from './project-settings.mjs';
import {exportMixedSpine} from './interop-asset-spine-bake.mjs';
import {exportFormat,prepareImport} from './interop.mjs';
import {evaluateFrames} from './capture-timeline.mjs';
import {boneTracks,boneDeviation} from './pose-bake.mjs';

function open(data){
  const m=blankProject('copy',160,120);
  const {command}=prepareImport(m,'spine-4.2',data,{animation:'take'});
  documentSession(m).dispatch(command);
  return m;
}
const run=(model,extra={})=>exportMixedSpine(model,{animation:'take',bake:{bones:true,...extra}});
const at=(model,time,bone='root')=>evaluateFrames(model,[{time}],{bones:[bone]}).next().value.skeleton.world.get(bone);

function reach(){
  const model=follower(),{rig}=model;
  rig.bones.push({id:'hand',x:24,y:0,angle:12,length:12,parent:'upper'});
  Object.assign(rig.bones.find(b=>b.id==='tag'),{x:40,y:-10});
  rig.constraints=[{id:'link',type:'ik',bones:['upper','hand'],targetBone:'tag',mix:.6,solver:'axis',bend:-1}];
  documentSession(model);
  return model;
}

test('Spine 骨轨 · 保持原生局部对数缩放，线性交接大幅缩放需重新减键',()=>{
  const model=wideScale();
  const frames=[.25,1,4].map((sx,i)=>({time:i/2,bones:{root:[sx,0,0,1,0,0]}}));
  const [local]=boneTracks(model,frames,['root'],'local',.01);
  assert.equal(local.keys.length,2);
  const {data,report}=run(model),direct=structuredClone(data);
  const rows=direct.animations.take.bones.root;
  assert.ok(rows.scalex.length>2);
  rows.scalex=[rows.scalex[0],rows.scalex.at(-1)];
  const actual=at(model,.5),linear=at(open(direct),.5),mixed=at(open(data),.5);
  assert.equal(actual[0],1);
  assert.equal(linear[0],2.125);
  assert.equal(boneDeviation(actual,linear,40),45);
  assert.ok(boneDeviation(actual,mixed,40)<.01&&report.bake.boneMaxError<.01);
  assert.ok(report.losses.some(s=>s.includes('angle/root/local')));
  const {data:projection}=run(line([[0,.25],[1,4]],'projection','scaleX').model);
  assert.equal(projection.animations.take.bones.root.scalex.length,2);
});

test('Spine 骨轨 · 连续两圈可用两个旋转键回编，普通直轨保持原关键点与曲线',()=>{
  const {model,session}=line([[0,0],[1,720]]);
  const {data}=run(model);
  const keys=data.animations.take.bones.root.rotate;
  assert.equal(keys.length,2);
  assert.ok(Math.abs(keys[1].value+720)<1e-7);
  const reopened=open(data);
  for(let t=0;t<=1;t+=.125)assert.ok(boneDeviation(at(model,t),at(reopened,t),40)<1e-6);
  session.dispatch({op:'motion-layer',id:'dial',enabled:false});
  const value={kind:'bone',channel:'x',target:'root',keys:[[0,1,'smooth'],[.45,42],[1,-10]]};
  session.dispatch({op:'property-set',id:'x',value});
  const direct=exportFormat(model,'spine-4.2',{animation:'take'}).data;
  const selection=run(model);
  assert.equal(selection.report.bake.boneTargets,0);
  assert.equal(selection.report.bake.boneDirect,1);
  assert.deepEqual(selection.data.animations,direct.animations);
  assert.throws(()=>run(model,{fps:241}),e=>e.at==='asset.options.bake.fps');
});

test('Spine 骨轨 · 单精度正反阶跃和锚点的原钟、输出时钟两套误差分别核对',()=>{
  for(const [keys,layer] of [
    [[[0,0,'step'],[.3,90]],{}],
    [[[0,0,'step'],[.7,90]],{rate:-1,offset:1}],
    [[[0,0,'step'],[.25,90,'inverseStep'],[.5,-90]],{}],
    [[[0,0,'inverseStep'],[.5,90]],{}]
  ]){
    const {model}=line(keys,'bone','angle',layer);
    assert.throws(()=>run(model),e=>e.at==='asset.options.bake.snapSteps');
    const {data,report}=run(model,{snapSteps:true}),r=report.bake,reopened=open(data);
    assert.equal(r.boneSnapped,1);
    assert.ok(r.boneMaxShift>0&&r.boneMaxShift<1e-7);
    assert.ok(r.boneRawError>50&&r.boneMaxError<1e-6);
    assert.ok(report.losses.some(s=>s.includes('单精度')));
    for(const {time} of data.animations.take.bones.root.rotate){
      for(const d of [-1,0,1]){
        const t=neighbor32(time,d);
        if(t>=0&&t<=1)assert.ok(boneDeviation(at(model,t),at(reopened,t),40)<1e-6,'锚点 '+t);
      }
    }
  }
});

test('Spine 骨轨 · 保留同刻事件，拒绝时序相撞、过密阶跃和翻面',()=>{
  const scene=time=>line([[0,0,'step'],[time,85]]);
  const event=(s,time)=>s.session.dispatch({op:'motion-event',id:'cue',name:'click',time});
  const options={snapSteps:true,events:true},same=scene(.7);
  event(same,.7);
  const {data,report}=run(same.model,options);
  assert.equal(report.bake.boneSnappedTime,data.animations.take.events[0].time);
  const near=scene(.300000001);
  event(near,.300000003);
  assert.throws(()=>run(near.model,options),e=>e.at==='asset.options.bake.bones'&&e.message.includes('先后'));
  const dense=line([[0,0,'step'],[.3,40,'step'],[.300000002,-20]]);
  assert.throws(()=>run(dense.model,{snapSteps:true}),/无法分离/);
  const cross=line([[0,.25],[1,-4]],'projection','scaleX');
  assert.throws(()=>run(cross.model),e=>e.message.includes('翻面')&&e.hint.includes('分段'));
});

test('Spine 骨轨 · 局部最终姿态不能提前送给跟随骨，跨骨 IK 不能只关闭半条链',()=>{
  const model=follower();
  assert.throws(()=>run(model,{bones:['upper']}),e=>e.message.includes('follow')&&e.hint.includes('tag'));
  const {data,report}=run(model);
  assert.equal(report.bake.boneTargets,2);
  assert.equal(data.animations.take.transform.follow[0].mixRotate,0);
  const direct=structuredClone(data);delete direct.animations.take.transform;
  const expected=at(model,1,'tag');
  assert.ok(Math.abs(boneDeviation(expected,at(open(direct),1,'tag'),24)-24)<1e-6);
  assert.ok(boneDeviation(expected,at(open(data),1,'tag'),24)<.01);
  const chained=reach();
  assert.throws(()=>run(chained,{bones:['upper']}),e=>e.message.includes('link')&&e.hint.includes('hand'));
  const pair=run(chained);
  assert.equal(pair.report.bake.boneTargets,2);
  assert.equal(pair.data.animations.take.ik.link[0].mix,0);
  assert.equal(pair.data.ik[0].mix,.6);
});

test('Spine 骨轨 · 六通道物理只在新动作停用，重开乱序跳帧与原工程一致',()=>{
  const model=tail(),{data,report}=run(model),round=open(data);
  assert.equal(report.bake.boneMuted,1);
  assert.equal(data.physics[0].mix,1);
  assert.deepEqual(data.animations.take.physics.lag.mix,[{time:0,value:0}]);
  assert.ok(report.bake.boneMaxError<.01);
  for(const t of [.5,1,0,.1474,.712])assert.ok(boneDeviation(at(model,t,'tip'),at(round,t,'tip'),18)<.01);
});

test('Spine 骨轨 · 三骨导向只关闭新动作的路径混合，急剧变向超差拒写',()=>{
  const bones=['a','b','c'];
  const {data,report}=run(belt(),{bones});
  assert.equal(report.bake.boneTargets,3);
  assert.equal(report.bake.boneMuted,1);
  assert.equal(data.path[0].mixRotate,.7);
  assert.deepEqual(data.animations.take.path.chain.mix,[{time:0,mixRotate:0,mixX:0,mixY:0}]);
  assert.ok(data.animations.slide.path.chain.mix.length>=2);
  assert.throws(()=>run(belt(true),{bones}),e=>e.at==='asset.options.bake.bones'&&e.message.includes('世界骨轴误差'));
});

test('Spine 骨轨 · 合并的邻近原时刻仍需复查，保留容差内微动，拒绝被吞掉的窄峰',()=>{
  const peak=angle=>line([[0,0],[.3,0],[.3000001,angle],[.3000002,0],[1,0]]).model;
  const source=peak(78);
  assert.ok(boneDeviation(at(source,.3),at(source,.3000001),40)>50);
  assert.throws(()=>run(source),e=>e.message.includes('0.3000001')&&e.hint.includes('合并'));
  const {report}=run(peak(.001));
  assert.ok(report.bake.boneMaxError>.00069&&report.bake.boneMaxError<.0007);
  assert.equal(report.bake.boneTime,.3000001);
});

test('Spine 骨轨 · 无关滑块不影响点名预演，只反查驱动目标骨的滑块',()=>{
  const model=follower();
  model.rig.bones.push({id:'badge',parent:'root',x:0,y:0,angle:0,length:10});
  const drive={id:'drive',kind:'bone',target:'badge',channel:'angle',keys:[[0,0],[1,20]]};
  model.animation.clips=[{id:'tagClip',duration:1,tracks:{},propertyTracks:[drive]}];
  model.rig.sliders=[{id:'pad',clip:'tagClip',range:[0,1],value:.25}];
  const selected=()=>run(model,{bones:['upper','tag']});
  const {report}=selected();
  assert.ok(report.losses.some(s=>s.includes('pad')&&s.includes('badge')));
  assert.equal(report.bake.boneSliders,undefined);
  drive.target='upper';
  assert.equal(selected().report.bake.boneSliders,1);
});

test('Spine 骨轨 · 静态滑块固定取值，拒绝同名改写、超出预算与错误选项',()=>{
  const {model}=line([[0,0],[1,18]]);
  assert.throws(()=>exportMixedSpine(model,{animation:'angle',bake:{bones:true}}),e=>e.hint.includes('animation'));
  for(const extra of [{bones:[]},{bones:['root','root']},{bones:{}},{boneTolerance:0},{bones:false,events:true,boneTolerance:.1},
    {fps:0},{tolerance:1e-5}])assert.throws(()=>run(model,extra),e=>e.at.startsWith('asset.options.bake')&&!!e.hint);
  model.rig.sliders=[{id:'pad',clip:'angle',range:[0,1],value:.25}];
  const {data,report}=run(model);
  assert.equal(report.bake.boneSliderProbes,0);
  assert.ok(Math.abs(at(open(data),1)[1]-Math.sin(Math.PI/40))<1e-7);
  const dense=line([[0,0,'step'],[.5,2]],'bone','angle',{rate:100000,loop:true});
  assert.throws(()=>run(dense.model),e=>e.at==='asset.options.bake.bones'&&e.message.includes('65534'));
});
