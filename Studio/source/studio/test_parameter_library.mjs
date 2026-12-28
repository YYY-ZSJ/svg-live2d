import test from 'node:test';
import assert from 'node:assert/strict';
import {documentSession,sample} from './model.mjs';
import {blankProject} from './project-settings.mjs';
import {templateCommands} from './parameter-templates.mjs';
import {planParameterRename} from './parameter-rename.mjs';
import {buildKeyform} from './keyforms.mjs';
import {closeSeam} from './interpolation-panel.mjs';
import {bookmarkPose} from './parameter-library.mjs';
import {modelingFixture} from './test_modeling_fixture.mjs';
import {warpFixture} from './test_warp_fixture.mjs';
import {loadModel,createInstance} from './web-runtime.mjs';
import {fox} from './example-fox.mjs';
import {faceMapping} from './face-tracking.mjs';
import {prepareImport,exportFormat} from './interop.mjs';

test('L03 · 互换 ID，双骨、关键形、插槽和绘序按用途迁移，同名事件和插槽 ID 不变',()=>{
  const s=documentSession(modelingFixture()),m=s.model;
  s.dispatch({op:'motion-event',id:'wardrobe',time:1.2,name:'bend',payload:{parameter:'turn'}});
  s.dispatch({op:'param.group',id:'arm',members:['turn','bend']});
  s.dispatch({op:'param.bookmark',id:'elbow',values:{turn:10,bend:50}});
  const map={bend:'turn',turn:'bend',smile:'收缩',wardrobe:'换装'};
  const before=structuredClone(m);
  const changes=planParameterRename(m,map);
  assert.ok(changes.references.some(r=>r.path.endsWith('drivers/angle/0/parameter')));
  s.dispatch({op:'param.rename',map});
  assert.equal(m.rig.slots[0].id,'wardrobe');assert.equal(m.rig.slots[0].parameter,'换装');
  assert.deepEqual(m.animation.events,before.animation.events);
  assert.equal(m.rig.forms[0].axes[1].parameter,'turn');
  assert.equal(m.rig.orders[0].parameter,'bend');
  assert.deepEqual(m.rig.parameterGroups[0].members,['bend','turn']);
  assert.deepEqual(bookmarkPose(m,'elbow').values,{bend:10,turn:50});
  const a=createInstance(loadModel(before)),b=createInstance(loadModel(m));
  for(let i=0;i<=180;i++){
    const dt=i?1/60:0;
    const first=a.update(dt),second=b.update(dt);
    assert.deepEqual(first.modeling.bones,second.modeling.bones);
    assert.deepEqual(first.modeling.slots,second.modeling.slots);
    for(const [from,to] of Object.entries(map))assert.equal(first.pose[from],second.pose[to]);
  }
  a.dispose();b.dispose();
  s.dispatch({op:'undo'});
  for(const k of ['rig','pose','animation'])assert.deepEqual(m[k],before[k]);
  s.dispatch({op:'redo'});const fresh=documentSession(JSON.parse(JSON.stringify(m)));
  fresh.dispatch(bookmarkPose(fresh.model,'elbow'));assert.equal(fresh.model.pose.turn,50);
});

test('L03 · 模板保留手改范围、重复套用幂等、缺失引用和冲突改名整批回滚',()=>{
  for(const kind of ['avatar','action','standard']){
    const m=blankProject('样稿',256,256),s=documentSession(m);
    s.dispatch({op:'param.set',id:'yaw',value:{min:-45,max:45,label:'偏航'}});
    const take=templateCommands(m,kind);s.dispatch(take.command);
    assert.equal(m.rig.parameters.yaw.label,'偏航');
    if(kind==='standard')assert.equal(m.rig.parameters.ParamEyeROpen.default,1);
    assert.equal(templateCommands(m,kind).command.commands.length,0);
    const copy=JSON.stringify(m),other=take.created[0];
    for(const map of [{yaw:other},{yaw:'__proto__'},{missing:'face'},{yaw:'123'},{yaw:'face',[other]:'face'}]){
      assert.throws(()=>s.dispatch({op:'param.rename',map}));assert.equal(JSON.stringify(m),copy);
    }
    assert.throws(()=>s.dispatch({op:'param.remove',id:other}),/分组/);
    assert.equal(JSON.stringify(m),copy);
  }
});

test('L03 · 自动面捕、逐轨混合、原始格式参数名和口型生成跟随中文改名',()=>{
  const m=fox(),s=documentSession(m);
  const format='cubism-exp3',data={Parameters:[{Id:'ParamEyeLOpen',Blend:'Multiply',Value:.7},
    {Id:'ParamEyeROpen',Blend:'Multiply',Value:.6},{Id:'ParamMouthOpenY',Value:.2,Blend:'Add'}]};
  s.dispatch(prepareImport(m,format,data,{id:'face',layer:'show'}).command);
  const orig=exportFormat(m,format,{id:'face'}).data;
  const map=Object.fromEntries(Object.keys(m.pose).map((id,i)=>[id,'通道'+i]));
  const before=faceMapping(m.rig.parameters),poses=Array.from({length:61},(_,i)=>sample(m,i/15));
  s.dispatch({op:'param.rename',map});
  for(const [key,id] of Object.entries(before))assert.equal(faceMapping(m.rig.parameters)[key],map[id]);
  for(const [i,pose] of poses.entries()){
    const other=sample(m,i/15);
    for(const [k,v] of Object.entries(pose))assert.equal(other[map[k]],v);
  }
  assert.deepEqual(exportFormat(m,format,{id:'face'}).data,orig);
  s.dispatch({op:'viseme-bake',id:'speak',duration:2,cues:[{shape:'A',time:.5}]});
  assert.equal(m.animation.clips.at(-1).tracks[map.open][1][1],1);
  assert.equal(prepareImport(m,format,data,{id:'second'}).report.losses.length,0);
});

test('L03 · 变形器轴、输入驱动与输出驱动按同一映射交换',()=>{
  const m=warpFixture(),s=documentSession(m),first=m.rig.deformers[0].axes[0].parameter;
  s.dispatch({op:'param.set',id:'input',value:{min:0,max:1}});
  s.dispatch({op:'param.set',id:'output',value:{min:0,max:1}});
  s.dispatch({op:'driver.set',source:'input',target:'output',keys:[[0,1],[1,0]]});
  s.dispatch({op:'param.rename',map:{[first]:'变形',input:'output',output:'input'}});
  assert.equal(m.rig.deformers[0].axes[0].parameter,'变形');
  s.dispatch({op:'pose',values:{output:.35}});assert.equal(sample(m,0).input,.65);
});

test('L03 · 发饰 720 段保长，时间轴、分层、输入平滑与循环姿态在 ±180° 接续',()=>{
  const m=blankProject('环形发饰',96,96),s=documentSession(m);
  s.dispatch({op:'param.set',id:'angle',value:{min:-180,max:180,default:0,repeat:true}});
  s.dispatch({op:'track',name:'angle',keys:[[0,179,'linear'],[2,-179],[4,178]]});
  const f=closeSeam({axes:[{parameter:'angle',keys:[-180,-90,0,90,180]}],arc:[0,0],
    keys:[[-180,-12,0],[-90,0,-12],[0,12,0],[90,0,12],[180,4,4]].map(([a,x,y])=>({at:[a],value:{move:[x,y]}}))},0);
  const position=buildKeyform(f);
  let maxError=0,step=0,prev;
  for(let i=0;i<=720;i++){
    const p=sample(m,i/180),xy=position(p).move;
    maxError=Math.max(maxError,Math.abs(Math.hypot(...xy)-12));
    if(prev)step=Math.max(step,Math.hypot(xy[0]-prev[0],xy[1]-prev[1]));
    prev=xy;
  }
  assert.ok(maxError<1e-12&&step<.003);
  assert.equal(Math.abs(sample(m,1).angle),180);
  s.dispatch({op:'pose',values:{angle:542}});assert.equal(m.pose.angle,-178);
  const actor=createInstance(loadModel(m));
  actor.input('sensor',{angle:-179},{smoothing:1});
  assert.ok(Math.abs(actor.update(.04).pose.angle)>178);actor.dispose();
  s.dispatch({op:'motion-clip',id:'opposite',tracks:{angle:[[0,-179]]}});
  s.dispatch({op:'motion-layer',clip:'opposite',id:'mix',weight:.5});
  assert.equal(Math.abs(sample(m,0).angle),180);
  s.dispatch({op:'motion-layer-remove',id:'mix'});
  s.dispatch({op:'track',name:'angle',keys:[[0,-180,'linear'],[4,180]]});
  assert.equal(sample(m,2).angle,0);
});
