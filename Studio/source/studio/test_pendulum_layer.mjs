import test from 'node:test';
import assert from 'node:assert/strict';
import {blankProject} from './project-settings.mjs';
import {documentSession} from './model.mjs';
import {loadModel,createInstance} from './web-runtime.mjs';
import {poseEvaluator,sampleAuthoredMotion,sampleMotion} from './motion-runtime.mjs';
import {prepareEdit} from './ai-task.mjs';
import {capabilities} from './capabilities.mjs';
import {findItems} from './ai-query.mjs';

function setup(planar=false,animated=true){
  const m=blankProject('一束发梢',100,100);
  for(const id of ['yaw','mapped','driver','tail','strength','lip']){
    const rest=id==='strength'?1:0;
    m.rig.parameters[id]={min:-1,max:1,default:rest};
    m.pose[id]=rest;
  }
  m.animation.duration=1;
  if(animated)m.animation.tracks.yaw=[[0,-.7,'linear'],[1,.4]];
  m.animation.clips=[{id:'slide',duration:1,tracks:{mapped:[[0,-1,'linear'],[1,1]]}}];
  m.rig.sliders=[{id:'follow',clip:'slide',parameter:'yaw',range:[-1,1]}];
  m.rig.parameterDrivers=[{source:'mapped',target:'driver',keys:[[-1,-1],[1,1]]}];
  const chain=planar?{solver:'planar',wind:[1,0],gravity:[0,60],
    inputs:[{parameter:'driver',channel:'windX',gain:90}],segments:[{length:9,output:'tail',gain:.01}]}:
    {input:'driver',segments:[{output:'tail',frequency:2,damping:.7,gain:1}]};
  m.rig.pendulums=[{id:'locks',mixParameter:'strength',...chain}];
  return documentSession(m);
}

function stacked(planar,mode){
  const s=setup(planar);
  s.dispatch({op:'motion-clip',id:'look',duration:1,tracks:{yaw:[[0,.85]],strength:[[0,.05]]}});
  if(mode!=='prior')s.dispatch({op:'motion-layer',id:'fix',clip:'look',drivePendulums:mode==='follow'});
  s.dispatch({op:'motion-layer',id:'later',clip:'look',weight:.2});
  return documentSession(JSON.parse(JSON.stringify(s.model))).model;
}

for(const planar of [true,false])test((planar?'二维摆链':'单轴摆链')+'只略过指定层，保留同片段的后续覆盖、滑块和实时输入',()=>{
  const models=['prior','keep','follow'].map(mode=>stacked(planar,mode));
  for(const physicsClock of ['live','timeline']){
    const actors=models.map(m=>createInstance(loadModel(m),{physicsClock}));
    let swing=0,changed=0;
    function check([prior,keep,follow]){
      assert.equal(keep.pose.tail,prior.pose.tail);
      for(const id of ['yaw','driver','strength','mapped'])assert.equal(keep.pose[id],follow.pose[id]);
      swing=Math.max(swing,Math.abs(keep.pose.tail-follow.pose.tail));
      changed=Math.max(changed,Math.abs(keep.pose.yaw-prior.pose.yaw));
    }
    for(const a of actors)a.input('cam',{yaw:.15},{smoothing:.2,weight:.4,timeout:.2,release:.1});
    for(const dt of [.04,.1,.12,.16,.07])check(actors.map(a=>a.update(dt)));
    for(const a of actors)a.release('cam');
    check(actors.map(a=>a.update(.03)));
    for(const t of [1,.2,.6,0])check(actors.map(a=>a.seek(t)));
    assert.ok(swing>.001&&changed>.1);
    for(const a of actors)a.dispose();
  }
});

test('只改朝向仍能找到经滑块、驱动映射才抵达的发梢，图层可切回默认并撤销',()=>{
  const s=setup(),before=structuredClone(s.model);
  const repair={from:.15,to:.6,values:{yaw:.8},drivePendulums:false};
  const {command,result}=prepareEdit(s,{performance:{repair}});
  assert.deepEqual(result.performance.repair.pendulums,['locks']);
  assert.equal(result.performance.repair.drivePendulums,false);
  for(const {op,...data} of command.commands){
    const fields=capabilities('editor',op).fields.map(name=>name.replace(/\?$/,''));
    for(const name of Object.keys(data))assert.ok(fields.includes(name),op+' 缺少 '+name);
  }
  assert.deepEqual(s.model,before);
  s.dispatch(command);
  const query=()=>findItems(s.model,{kind:'layers',q:'repair'}).items[0];
  assert.equal(query().drivePendulums,false);
  const times=[.62,.4,.11,.15,.6,1];
  for(const t of times)assert.equal(sampleMotion(s.model,t).tail,sampleMotion(before,t).tail);
  assert.notEqual(sampleMotion(s.model,.4).yaw,sampleMotion(before,.4).yaw);
  s.dispatch({op:'motion-layer',id:'repair',volume:.9});
  assert.equal(query().drivePendulums,false);
  s.dispatch({op:'motion-layer',id:'repair',drivePendulums:true});
  assert.equal(query().drivePendulums,undefined);
  assert.notEqual(sampleMotion(s.model,.62).tail,sampleMotion(before,.62).tail);
  s.dispatch({op:'undo'});
  assert.equal(query().drivePendulums,false);
  s.dispatch({op:'redo'});
  assert.equal(query().drivePendulums,undefined);
});

test('只改基础姿态不重挂时，预先采样过的摆链与重开一致',()=>{
  for(const drivePendulums of [false,true]){
    const s=setup(false,false),m=s.model;
    s.dispatch(prepareEdit(s,{cues:[{id:'lip',at:.3,values:{lip:.7},drivePendulums}]}).command);
    const evaluate=poseEvaluator(m);
    const at=t=>evaluate(sampleAuthoredMotion(m,t),{animation:true,time:t});
    assert.equal(at(.55).tail,0);
    s.dispatch({op:'pose',values:{yaw:.7}});
    assert.deepEqual(at(.3),sampleMotion(m,.3));
    assert.ok(Math.abs(at(.5).tail-.7)<1e-8);
  }
});

test('无效的受力选项被原生命令、工程重开和返修短入口拒绝',()=>{
  const s=setup();
  for(const v of [0,'false',null]){
    const op={op:'motion-layer',id:'bad',clip:'slide',drivePendulums:v};
    assert.throws(()=>s.dispatch(op),/drivePendulums/);
    assert.throws(()=>prepareEdit(s,{performance:{repair:{from:.1,to:.2,channels:['yaw'],drivePendulums:v}}}),/drivePendulums/);
    const bad=stacked(false,'keep');
    bad.animation.layers[0].drivePendulums=v;
    assert.throws(()=>documentSession(bad),/drivePendulums/);
  }
});
