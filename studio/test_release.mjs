import assert from 'node:assert/strict';
import test from 'node:test';
import {scout} from './example-scout.mjs';
import {cape} from './example-cape.mjs';
import {hairTest} from './example-pendulum.mjs';
import {captureTimeline} from './capture-timeline.mjs';
import {pack} from './storage.mjs';
import {releaseDocument} from './release-document.mjs';
import {loadModel,createInstance} from './web-runtime.mjs';

const imports=s=>JSON.parse(s.match(/<script type="importmap">(.+?)<\/script>/s)[1]).imports;
const data=(page,id)=>JSON.parse(page.split('id="'+id+'">')[1].split('</script>')[0]);

test('R01 · 发行包和编辑器的发布路径一致，旧工程不变，标题不会截断内联脚本',()=>{
  const m=scout();m.version=1;
  m.title='</script><div title="$&">__MODEL__ __STUDIO_IMPORTS__ __RELEASE_MANIFEST__';
  m.history={cursor:1,entries:['secret-edit']};
  const original=structuredClone(m);
  const editor=pack(m,'editor'),release=pack(m,'release'),player=pack(m,'player');
  const manifest=data(editor,'releaseManifest'),all=imports(editor);
  assert.equal(data(editor,'project').title,m.title);
  assert.equal(releaseDocument(m,manifest,all),release);
  delete all['studio/release-player.mjs'];
  assert.throws(()=>releaseDocument(m,manifest,all),/缺少模块/);
  assert.ok(!player.includes('id="releaseManifest"'));
  assert.ok(!release.includes('secret-edit')&&!release.includes('</script><div title='));
  const model=data(release,'model'),keys=Object.keys(imports(release));
  assert.equal(model.version,2);assert.equal(model.title,m.title);assert.ok(!Object.hasOwn(model,'history'));
  assert.deepEqual(model,JSON.parse(JSON.stringify(loadModel(m))));
  assert.ok(keys.includes('studio/web-runtime.mjs')&&keys.includes('studio/batch-stage.mjs'));
  for(const key of keys)assert.doesNotMatch(key,/(-panel|-commands|\/(change-data|model|ui|editor-tools|storage|release-document))\.mjs$/);
  assert.ok(release.length<editor.length);
  assert.deepEqual(m,original);assert.throws(()=>loadModel({...m,version:3}));
});

test('R01 · 定位丢弃临时输入、队列和积压事件，保留穿戴与独立循环状态',()=>{
  const m=scout(),d=m.animation.duration;
  m.animation.events=[{id:'frame',name:'land',time:.2}];
  const model=loadModel(m),log=[];
  const a=createInstance(model,{onEvent:e=>log.push(e.name??e.type)}),b=createInstance(model);
  a.wear(['crimson']);a.setLoop(false);
  a.input('ctrl',{stride:0});a.play(1,'slash');a.queue(1,'hurt');a.update(.06);
  assert.deepEqual(log,['start']);
  a.seek(.25);a.update(.14);
  assert.deepEqual(a.previewWear().requested,['crimson']);assert.deepEqual(b.previewWear().requested,[]);
  b.seek(.39);const base=b.observe();
  assert.equal(a.observe().pose.stride,base.pose.stride);
  assert.ok(Math.abs(a.observe().pose.cloth1)>1);assert.equal(base.pose.cloth1,0);
  assert.deepEqual(a.observe().modeling.properties.bones,base.modeling.properties.bones);
  assert.deepEqual(log,['start']);
  a.update(1.6);assert.equal(a.time,d);assert.ok(a.elapsed>d);assert.equal(b.time,.39);
  assert.equal(a.loop,false);assert.equal(b.loop,true);
  a.setLoop(true);a.update(.21);assert.ok(Math.abs(a.time-.21)<1e-9);
  assert.deepEqual(log,['start','land']);
  a.seek(d);a.update(0);assert.equal(a.time,d);assert.equal(a.elapsed,d);
  assert.throws(()=>a.setLoop(1));assert.throws(()=>a.seek(-1));assert.throws(()=>a.seek(NaN));
  assert.throws(()=>a.seek(d+.1));assert.equal(a.time,d);
  a.seek(0);a.record(true);a.update(.01);a.update(.05);
  const before=a.observe();assert.throws(()=>a.seek(0),/录制/);assert.deepEqual(a.observe(),before);
  assert.equal(a.record(false).length,2);a.dispose();a.dispose();assert.throws(()=>a.seek(0),/释放/);
  b.dispose();assert.throws(()=>createInstance(model,{physicsClock:'invalid'}));
});

test('R01 · 时间轴模式跳转至约束后骨架和二维摆链，播放与独立烘焙一致',()=>{
  for(const m of [cape(),hairTest()]){
    const actor=createInstance(loadModel(m),{physicsClock:'timeline'});
    const bones=m.rig.bones?.map(b=>b.id)??[],frames=captureTimeline(m,{bones});
    function verify(report,{pose,bones:world}){
      for(const id of Object.keys(pose))assert.ok(Math.abs(pose[id]-report.pose[id])<1e-7,id);
      if(!world)return;
      const solved=report.modeling.solvedBones??report.modeling.bones;
      for(const id of bones)for(const [i,x] of world[id].entries())assert.ok(Math.abs(x-solved[id][i])<1e-7,id);
    }
    for(const [i,frame] of frames.entries())verify(actor.update(i?1/30:0),frame);
    for(const i of [frames.length-1,0,54,107,25,108,3,61,60,62,29])verify(actor.seek(frames[i].time),frames[i]);
    actor.dispose();
  }
});
