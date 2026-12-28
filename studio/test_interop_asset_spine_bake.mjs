import assert from 'node:assert/strict';
import test from 'node:test';
import {prepareEdit} from './ai-task.mjs';
import {prepareImport,exportFormat} from './interop.mjs';
import {exportMixedSpine} from './interop-asset-spine-bake.mjs';
import {nativeMesh} from './interop-reader-refine.mjs';
import {neighbor32} from './interop-spine-tracks.mjs';
import {documentSession} from './model.mjs';
import {meshFixture,importedMesh} from './test_interop_mesh_fixture.mjs';

function reopen(data){
  const {model,options}=meshFixture(),session=documentSession(model);
  const ready=prepareImport(model,'spine-4.2',JSON.parse(JSON.stringify(data)),{...options,animation:'take'});
  assert.deepEqual(ready.report.losses,[]);
  session.dispatch(ready.command);
  return model;
}
function compare(source,target,index,times){
  const frame=m=>nativeMesh(m,m.animation,m.rig.skins[index]);
  const old=frame(source),fresh=frame(target);
  let worst=0;
  for(const t of times){
    const a=old(t),b=fresh(t);
    for(const [i,[x,y]] of a.entries())worst=Math.max(worst,Math.hypot(x-b[i][0],y-b[i][1]));
  }
  return worst;
}

test('Spine 主轴修形 · 另取动作名完整保留源片段、换装、事件与分骨轨，独立重开逐点对照',()=>{
  const {model,session}=importedMesh('swing');
  const deform={id:'blue',at:.4,pick:[120,62],move:[3,-2],radius:32,bone:'arm'};
  session.dispatch(prepareEdit(session,{weights:{from:.2,to:.65,deform}}).command);
  const old=structuredClone(model),bake={deforms:['blue'],tolerance:.00015};
  const direct=exportFormat(model,'spine-4.2',{animation:'take'});
  assert.ok(direct.report.losses.some(s=>s.includes('组合播放层')));
  const {data,report}=exportMixedSpine(model,{animation:'take',bake});
  assert.equal(report.losses.length,1);
  assert.match(report.losses[0],/图集/);
  for(const [name,clip] of Object.entries(direct.data.animations)){
    if(name!=='take')assert.deepEqual(data.animations[name],clip);
  }
  const {take,swing}=data.animations;
  assert.deepEqual(take.attachments.special,swing.attachments.special);
  assert.deepEqual(take.events,swing.events);
  assert.deepEqual(take.bones,swing.bones);
  assert.ok(report.bake.firstError>bake.tolerance&&report.bake.maxError<=bake.tolerance&&report.bake.added>0);
  const target=reopen(data),times=Array.from({length:1002},(_,i)=>i/1001);
  assert.ok(compare(model,reopen(direct.data),0,times)>3);
  assert.ok(compare(model,target,0,times)<.0004);
  assert.ok(compare(model,target,1,times)<1e-6);
  assert.ok(target.animation.propertyTracks.some(r=>r.keys.some(k=>k[1].some(p=>p[2]?.arm))));
  const defaultName=exportMixedSpine(model,{bake});
  assert.ok(defaultName.report.losses.some(s=>s.includes('同名片段变形')));
  assert.deepEqual(defaultName.data.animations.swing,take);
  assert.deepEqual(model,old);
});

function cycles(rate=1){
  const {model,session}=importedMesh();
  model.animation.duration=3;model.animation.loop=false;
  session.dispatch({op:'motion-layer',id:'repeat',clip:'SpineClip.ripple',offset:rate<0?1:0,rate,loop:true});
  return model;
}

test('Spine 主轴修形 · 正反多周期按可表示时刻独立复验，严格模式拒绝漂移，显式对齐仍展示原始差异',()=>{
  const original=cycles(),bake={deforms:['gold']};
  assert.throws(()=>exportMixedSpine(original,{bake}),/修形回读误差/);
  for(const rate of [1,-1.25,2]){
    const model=cycles(rate),{data,report}=exportMixedSpine(model,{animation:'take',bake:{...bake,snapSteps:true}});
    const {maxError,rawMaxError,maxShift,snappedTime,sourceTime}=report.bake;
    assert.ok(maxError<.001&&maxShift>0);
    assert.equal(maxShift,Math.abs(snappedTime-sourceTime));
    assert.equal(snappedTime,Math.fround(sourceTime));
    if(rate>0){
      assert.ok(rawMaxError>2);
      const {rawTime,restoredAt,restoredShift}=report.bake;
      assert.equal(restoredShift,Math.abs(rawTime-restoredAt));
      assert.ok(restoredShift>0&&restoredShift<1e-6);
    }
    assert.ok(report.losses.some(s=>s.includes('原时钟修形误差')));
    assert.ok(report.losses.some(s=>s.includes('层 repeat')&&s.includes('deform SpineSkin.sleeve.band')));
    const times=Array.from({length:702},(_,i)=>Math.fround(i*3/701));
    for(const {time} of data.animations.take.attachments.special.sleeve.band.deform){
      if(time>0&&time<3)times.push(neighbor32(time,-1),Math.fround(time),neighbor32(time,1));
    }
    assert.ok(compare(model,reopen(data),1,times)<.001);
  }
});

test('Spine 主轴修形 · 对齐不会跨事件、吞掉独立的同刻姿态、错误合并紧邻切换',()=>{
  const run=model=>exportMixedSpine(model,{bake:{deforms:true,snapSteps:true}});
  const repeated=cycles();
  repeated.animation.events=[{name:'hit',id:'contact',time:2.40000002}];
  assert.throws(()=>run(repeated),e=>e.at==='asset.options.bake.snapSteps'&&/hit/.test(e.message));
  const {model}=importedMesh('swing');
  const row=model.animation.propertyTracks[0];
  delete row.timePrecision;
  const a=row.keys[0][1],b=row.keys[1][1],c=structuredClone(a);
  c[0][0]+=2;
  row.keys=[[0,a,'step'],[.333333,b,'inverseStep'],[1,c,'linear']];
  assert.throws(()=>run(model),/独立修形/);
  row.keys=[[0,a,'step'],[.333333,b,'step'],[.333333002,c,'linear']];
  assert.throws(()=>run(model),/两个切换/);
});

test('Spine 主轴修形 · 未转换的层内事件和参数逐项提示，拒绝冲突与区间拼接',()=>{
  const {model,session}=importedMesh();
  session.dispatch({op:'motion-layer',id:'placed',clip:'SpineClip.swing'});
  const bake={deforms:['blue']};
  const {losses}=exportMixedSpine(model,{bake}).report;
  for(const what of ['事件 1 条','参数 Spine.arm.angle','deform SpineSkin.'])
    assert.ok(losses.some(s=>s.includes('层 placed')&&s.includes(what)));
  assert.ok(!losses.some(s=>s.includes('组合播放层')));
  for(const options of [{bake:true},{bake:{}},{bake,id:'source'},{bake,main:true},
    {bake:{...bake,from:0}},{bake:{...bake,channels:[]}},{bake:{...bake,snapSteps:1}}])
    assert.throws(()=>exportMixedSpine(model,options),e=>e.at?.startsWith('asset.options.bake'));
});

test('Spine 主轴修形 · 指定网格无可导出的槽位时拒绝，原生片段和普通迁移仍可用',()=>{
  const {model,session}=importedMesh('swing');
  session.dispatch({op:'motion-bake',id:'keep',deforms:['blue']});
  assert.equal(model.animation.clips.at(-1).propertyTracks[0].target,model.rig.skins[0].id);
  const options={regions:{blue:{type:'region',width:80,height:40}}};
  const direct=exportFormat(model,'spine-4.2',options);
  assert.equal(direct.report.meshes,0);
  assert.throws(()=>exportMixedSpine(model,{...options,bake:{deforms:['blue']}}),
    e=>e.message.includes(model.rig.skins[0].id)&&e.hint.includes('meshBones'));
});
