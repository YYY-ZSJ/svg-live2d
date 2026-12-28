import assert from 'node:assert/strict';
import test from 'node:test';
import {planContact,queryContact} from './ai-contact.mjs';
import {documentSession} from './model.mjs';
import {prepareEdit} from './ai-task.mjs';
import {loadModel,createInstance} from './web-runtime.mjs';
import {at} from './geometry.mjs';
import {step,heel} from './example-step.mjs';
import {shiftedDial,footContact,handContact} from './examples/ai-contact-demo.mjs';
import {weightTimes} from './ai-weights-plan.mjs';

function planned(model,spec){
  const commands=[];
  const result=planContact(model,spec,c=>commands.push(c));
  return {result,command:{op:'batch',commands}};
}

const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' vs '+b);

test('AI 接触 · 脚跟只修选定时段，保留所有自由帧，一次撤销与重开',()=>{
  const m=step({audio:false}),s=documentSession(m),old=structuredClone(m);
  const spec={...heel,fadeFrames:0},query=queryContact(m,spec);
  assert.deepEqual(query.target,[162,252]);
  assert.deepEqual(queryContact(m,footContact),query);
  assert.deepEqual([query.peak,query.time,query.path],[17.08801,.625,34.17601]);
  const {command,result}=planned(m,spec);
  assert.deepEqual(result.affected,[.375,.875]);assert.equal(result.after.peak,0);
  assert.deepEqual(m,old);assert.equal(command.commands.length,2);
  s.dispatch(command);
  const disk=documentSession(JSON.parse(JSON.stringify(m)));
  const actors=[old,disk.model].map(d=>createInstance(loadModel(d)));
  for(const t of [...Array.from({length:481},(_,i)=>i/240),.37499999,.87500001]){
    const [a,b]=actors.map(r=>r.seek(t).modeling);
    if(t<.375||t>.875)assert.deepEqual(b.bones,a.bones);
    else assert.deepEqual(at(b.bones.front,heel.point),[162,252]);
  }
  actors.forEach(actor=>actor.dispose());
  assert.equal(queryContact(disk.model,{...spec,fps:240}).peak,0);
  disk.dispatch({op:'undo'});
  assert.deepEqual(disk.model.rig,old.rig);assert.deepEqual(disk.model.animation,JSON.parse(JSON.stringify(old.animation)));
  disk.dispatch({op:'redo'});assert.equal(queryContact(disk.model,spec).path,0);
});

test('AI 接触 · 持续握住移动挂点，保留 IK 交接与同链骨姿势，平台和躯干不动',()=>{
  const m=shiftedDial(),s=documentSession(m),old=structuredClone(m);
  const direct={bone:'wrist',reference:'lever',target:[8,-3],from:.75,to:3.25,fps:24};
  const query=queryContact(m,handContact);
  assert.deepEqual(query,queryContact(m,direct));
  assert.equal(query.space,'bone:lever');assert.equal(query.peak,8.544004);
  const pick=queryContact(m,{...direct,reference:undefined,target:undefined,from:.75,to:.76}).target;
  const picked=queryContact(m,{...direct,pick});
  close(picked.point[0],72);close(picked.point[1],0);close(picked.peak,query.peak);
  const {command,result}=planned(m,handContact);
  assert.deepEqual(result.affected,[.5,3.5]);
  s.dispatch(command);
  assert.deepEqual(m.rig.constraints.slice(0,-1),old.rig.constraints);
  assert.deepEqual(m.animation.propertyTracks.slice(0,-1),old.animation.propertyTracks);
  const actors=[old,m].map(project=>createInstance(loadModel(project)));
  let peak=0;
  for(let i=0;i<=480;i++){
    const t=i/120,[a,b]=actors.map(r=>r.seek(t).modeling);
    for(const [id,world] of Object.entries(a.bones)){
      if(!['arm','wrist'].includes(id)||t<=.5||t>=3.5)assert.deepEqual(b.bones[id],world);
      else world.slice(0,4).forEach((v,j)=>close(v,b.bones[id][j]));
    }
    if(t<.75||t>3.25)continue;
    const [x,y]=at(b.bones.wrist,[72,0]),[u,v]=at(b.bones.lever,[8,-3]);
    peak=Math.max(peak,Math.hypot(x-u,y-v));
  }
  actors.forEach(a=>a.dispose());close(peak,0);
  assert.throws(()=>planned(m,handContact),/无需|已在容差内/);
});

test('AI 接触 · 冲突的支点、参考骨循环和后置世界姿态覆盖均在写入前拒绝',()=>{
  const m=step({audio:false}),s=documentSession(m);
  const trial=other=>planned(m,{...heel,...other});
  for(const other of [{move:'rear'},{reference:'torso'},{reference:'gone'},{point:[1,NaN]},
    {axis:'z'},{pick:[1,2]},{target:'missing'},{fadeFrames:-4},{fps:241},{target:[1]},{maxError:-1}])
    assert.throws(()=>trial(other),e=>e.at?.startsWith('contact.'));
  const before=structuredClone(m);
  s.dispatch(trial({}).command);
  const planted=structuredClone(m);
  assert.throws(()=>trial({target:[167,252]}),e=>e.at==='contact.move'&&e.message.includes('pin-1'));
  assert.deepEqual(m,planted);s.dispatch({op:'undo'});assert.deepEqual(m.animation,before.animation);
  const keys=[[0,[1,0,0,1,180,186]]];
  s.dispatch({op:'property-set',id:'baked',value:{kind:'final',target:'front',channel:'world',keys}});
  assert.throws(()=>trial({target:[162,252]}),e=>e.hint.includes('烘焙'));
  assert.throws(()=>queryContact(shiftedDial(),{bone:'wrist',fps:240}),e=>e.at==='contact'&&e.hint.includes('分段'));
});

test('AI 接触 · 按 ID 复查保存的目标键，识别首帧也有同一偏差的后置姿态',()=>{
  const m=step({audio:false}),s=documentSession(m);
  const {command,result:{id:pin}}=planned(m,heel);
  s.dispatch(command);
  const restored=queryContact(m,{pin});
  assert.deepEqual(restored.range,[heel.from,heel.to]);assert.equal(restored.peak,0);
  assert.throws(()=>queryContact(m,{pin,from:0,to:1}),e=>e.at==='contact.from');
  assert.throws(()=>queryContact(m,{pin:'missing'}),e=>e.at==='contact.pin');
  const fixed=[1,0,0,1,180,186];
  s.dispatch({op:'property-set',id:'late',value:{kind:'final',target:'front',channel:'world',keys:[[0,fixed]]}});
  assert.equal(queryContact(m,heel).peak,0);
  const broken=queryContact(m,{pin});
  assert.deepEqual(broken.worst,[180,250]);assert.deepEqual(broken.goal,[162,252]);
  assert.ok(Math.abs(broken.peak-Math.hypot(18,2))<1e-5);
  const keys=[[.375,162],[.875,212]];
  s.dispatch({op:'property-set',id:'slide',value:{kind:'constraint',target:pin,channel:'targetX',keys}});
  const animated=queryContact(m,{pin});
  assert.deepEqual(animated.restTarget,[162,252]);assert.deepEqual(animated.goal,[212,252]);
  assert.equal(animated.time,.875);assert.equal(animated.path,50);
});

test('AI 接触 · 与前一级事件同批撤销，终态受世界烘焙覆盖时整批失败',()=>{
  const s=documentSession(step({audio:false})),before=structuredClone(s.model);
  const event={op:'motion-event',id:'step',time:.5};
  const fixed={op:'property-set',id:'locked',value:{kind:'final',target:'front',channel:'world',
    keys:[[0,[1,0,0,1,180,186]]]}};
  const contact={...heel,target:[162,252]};
  assert.throws(()=>prepareEdit(s,{ops:[event,fixed],contact}),e=>e.at==='contact.move'&&e.hint.includes('烘焙'));
  const {command,result}=prepareEdit(s,{ops:[event],contact});
  assert.equal(result.commands,3);assert.equal(result.contact.after.peak,0);
  assert.deepEqual(s.model,before);
  s.dispatch(command);assert.equal(s.model.animation.events[0].time,.5);
  assert.equal(queryContact(s.model,{pin:result.contact.id}).peak,0);
  s.dispatch({op:'undo'});assert.deepEqual(s.model.animation,before.animation);assert.deepEqual(s.model.rig,before.rig);
});

test('AI 接触 · 落脚本身恰好命中也要确认整段实际权重已接管',()=>{
  const original=step({audio:false}),commands=[];
  let verify;
  const {id}=planContact(original,heel,c=>commands.push(c),fn=>{verify=fn;});
  const s=documentSession(structuredClone(original));
  s.dispatch({op:'batch',commands});
  assert.equal(verify(s.model).peak,0);
  const keys=[[.25,0,'smooth'],[.375,.5,'inverseStep'],[.875,1,'smooth'],[1,0]];
  s.dispatch({op:'property-set',id,value:{kind:'constraint',target:id,channel:'mix',keys}});
  assert.equal(queryContact(s.model,heel).peak,0);
  const partial=e=>e.at==='contact.from'&&e.message.includes('0.375');
  assert.throws(()=>verify(s.model),partial);
  assert.throws(()=>queryContact(s.model,{pin:id,from:.375,to:.875}),partial);
});

test('AI 审片与接触 · 长片单独放宽采样容量，制作仍保留默认限制',()=>{
  const model={animation:{duration:20,tracks:{}}};
  const inspect=limit=>weightTimes(model,{},'audit',{limit});
  assert.throws(()=>inspect(),e=>e.at==='audit'&&e.message.includes('513'));
  assert.throws(()=>inspect(600),e=>e.message.includes('600'));
  assert.equal(inspect(65534).length,601);
  assert.equal(inspect(601).at(-1),20);
});
