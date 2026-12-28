import assert from 'node:assert/strict';
import test from 'node:test';
import {prepareEdit} from './ai-task.mjs';
import {documentSession} from './model.mjs';
import {evaluateFrames} from './capture-timeline.mjs';
import {propertySampler} from './property-sampler.mjs';
import {importedMesh,importedLinks} from './test_interop_mesh_fixture.mjs';
import {bakeDeforms} from './deform-bake.mjs';
import {grip} from './example-grip.mjs';
import {elbowLesson} from './example-elbow.mjs';

const clone=x=>JSON.parse(JSON.stringify(x));

function check(source,take,from,times,tolerance){
  const rows=take.propertyTracks.filter(r=>r.kind==='deform');
  const sample=propertySampler({...source,animation:{...take,propertyTracks:rows}});
  let peak=0;
  for(const {time,deforms} of evaluateFrames(source,times.map(time=>({time})),{deforms:true})){
    const actual=sample(time-from).deforms;
    for(const {target} of rows)actual[target].forEach(([u,v,extra],i)=>{
      const [x,y,bones]=deforms[target]?.[i]??[0,0];
      peak=Math.max(peak,Math.hypot(u-x,v-y));
      for(const id of new Set([...Object.keys(bones??{}),...Object.keys(extra??{})])){
        const [a,b]=bones?.[id]??[0,0],[c,d]=extra?.[id]??[0,0];
        peak=Math.max(peak,Math.hypot(u+c-x-a,v+d-y-b));
      }
    });
  }
  assert.ok(peak<=tolerance,'局部修形误差 '+peak);
}

test('主轴修形 · 加法叠层与世界骨烘在同一独立片段，裁切重开、撤销，不会重复播放',()=>{
  const {model,session}=importedMesh('swing');
  const deform={id:'blue',at:.4,pick:[120,62],move:[3,-2],radius:32,bone:'arm'};
  session.dispatch(prepareEdit(session,{weights:{from:.2,to:.65,deform}}).command);
  const old=clone(model.animation);
  const op={op:'motion-bake',id:'take',from:.2,to:.65,deforms:['blue'],bones:['arm'],fps:29,deformTolerance:.00015};
  const draft=prepareEdit(session,{ops:[op]});
  assert.deepEqual(clone(model.animation),old);
  session.dispatch(draft.command);
  const saved=documentSession(clone(model)),take=saved.model.animation.clips.at(-1);
  assert.equal(take.duration,op.to-op.from);
  assert.equal(take.baked,true);
  assert.deepEqual(take.propertyTracks.map(r=>r.kind),['final','deform']);
  const row=take.propertyTracks[1];
  assert.ok(row.keys.some(k=>k[1].some(p=>p[2]?.arm)));
  assert.equal(row.keys[0][0],0);
  assert.equal(row.keys.at(-1)[0],take.duration);
  const before=clone(saved.model.animation);
  before.clips.pop();assert.deepEqual(before,old);
  check(model,take,op.from,Array.from({length:997},(_,i)=>op.from+i*take.duration/996),op.deformTolerance);
  saved.dispatch({op:'undo'});
  assert.deepEqual(saved.model.animation,old);
  saved.dispatch({op:'redo'});
  assert.deepEqual(saved.model.animation.clips.at(-1),take);
});

test('主轴修形 · 反向循环的正反阶跃左右和恰好同刻都保留',()=>{
  const {model,session}=importedMesh();
  model.animation.duration=3;
  const layer={op:'motion-layer',id:'reverse',clip:'SpineClip.ripple',offset:1,rate:-1,loop:true};
  session.dispatch(layer);
  const cmd={op:'motion-bake',id:'reverseTake',deforms:true,fps:1};
  session.dispatch(cmd);
  const clip=model.animation.clips.at(-1);
  const times=[0,3];
  for(let i=0;i<3;i++){
    for(const t of [i+1-Math.fround(.4),i+1-Math.fround(.15),i+1])times.push(t-1e-8,t,t+1e-8);
  }
  check(model,clip,0,times.filter(t=>t<=3),.001);
  assert.equal(clip.propertyTracks.length,2);
  assert.ok(clip.propertyTracks.some(r=>r.keys.some(k=>k[2]==='inverseStep')));
});

test('主轴修形 · 控制骨滑块按原先主轴读值，截取袖口和蓄力参数',()=>{
  const m=grip(),session=documentSession(m);
  const cmd={op:'motion-bake',id:'charged',from:.43,to:1.69,deforms:['sleeve'],channels:['charge'],fps:9};
  session.dispatch(cmd);
  const take=m.animation.clips.at(-1);
  assert.ok(take.tracks.charge.length>=2);
  assert.equal(take.propertyTracks[0].target,'sleeve');
  check(m,take,cmd.from,Array.from({length:613},(_,i)=>cmd.from+take.duration*i/612),.001);
});

test('主轴修形 · 三片材料蒙皮共同变形，支持按需取其中两片',()=>{
  const s=documentSession(elbowLesson());
  const deform={id:'sleeve',pick:[56,48],radius:17,move:[3,-2],at:1,also:['lining','trim']};
  s.dispatch(prepareEdit(s,{weights:{from:.8,to:1.2,deform}}).command);
  const bake={from:.85,to:1.15,deforms:['sleeve','trim']};
  const {report,propertyTracks}=bakeDeforms(s.model,bake);
  assert.equal(report.targets,2);
  assert.ok(report.maxError<=report.tolerance);
  check(s.model,{propertyTracks,duration:.3},bake.from,[.85,.9123,1,1.04321,1.15],.001);
});

test('主轴修形 · 链接的独立与继承模式分开选择',()=>{
  const {model}=importedLinks('swing');
  const select=deforms=>bakeDeforms(model,{deforms});
  assert.equal(select(['gold']).propertyTracks[0].target,model.rig.meshLinks[0].id);
  assert.equal(select(['blue']).propertyTracks[0].target,model.rig.skins[0].id);
  assert.throws(()=>select(['jade']),/继承源网格/);
  assert.throws(()=>select(['blue',model.rig.skins[0].id]),/重复/);
  assert.equal(select(true).propertyTracks.length,2);
});

test('主轴修形 · 拒绝覆盖、无源、超限和不可表达输入，不改原稿',()=>{
  const {model,session}=importedMesh();
  const run=opts=>session.dispatch({op:'motion-bake',id:'take',deforms:true,...opts});
  assert.throws(()=>run({}),/修形轨/);
  session.dispatch({op:'motion-layer',id:'off',clip:'SpineClip.ripple',enabled:false});
  assert.throws(()=>run({deforms:['blue']}),/修形轨/);
  session.dispatch({op:'motion-layer',id:'off',enabled:true});
  const old=structuredClone(model);
  for(const opts of [{frames:[]},{id:'SpineClip.swing'},{deforms:[]},{deforms:'blue'},{deforms:['absent']},
    {channels:1},{tolerance:0},{fps:241},{from:-1},{to:100}])assert.throws(()=>run(opts));
  assert.deepEqual(model,old);
  model.animation.duration=180;
  assert.throws(()=>run({}),/超过 .* 采样点|超过 .* 个采样点/);
});
