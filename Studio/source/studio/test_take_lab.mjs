import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {documentSession} from './model.mjs';
import {sampleAuthoredMotion} from './motion-runtime.mjs';
import {takeLabDocument} from './take-lab.mjs';
import {labProject,openTake,repairTake,takeMarks} from './take-lab-model.mjs';
import {fox} from './example-fox.mjs';

const fixture=name=>JSON.parse(readFileSync(new URL('./examples/'+name+'.json',import.meta.url)));
const rows=fixture('face-marked-take'),request=fixture('face-repair').performance.repair;
const data=(html,id)=>JSON.parse(html.split('id="'+id+'">')[1].split('</script>')[0]);

test('公开对照页自带巡夜猫原画、绑定、录制及预设，未包含真实设备和网络协议调用',()=>{
  const html=takeLabDocument(),profile=data(html,'profile');
  assert.match(profile.example.svg,/巡夜猫/);assert.equal(data(html,'model'),null);
  assert.deepEqual(profile.frames,rows);assert.deepEqual(profile.repair,request);
  const {imports}=JSON.parse(html.split('type="importmap">')[1].split('</script>')[0]);
  assert.ok(imports['studio/take-lab-page.mjs']);
  for(const [name,url] of Object.entries(imports)){
    assert.ok(url.startsWith('data:text/javascript;base64,'),name);
    const source=Buffer.from(url.split(',')[1],'base64').toString('utf8');
    assert.doesNotMatch(source,/getUserMedia|new WebSocket|from ['"]node:/,name);
  }
});

test('项目、录制和名称中的脚本结束符保持为普通数据，历史操作不随页面分发',()=>{
  const payload='</script><script>alert(1)</script>__PROFILE__$&';
  const source=fox();source.title=payload;
  const original=structuredClone(source),marked=structuredClone(rows);
  marked[0].note=payload;
  const page=takeLabDocument(source,marked,request);
  assert.ok(!page.includes('<script>alert(1)</script>'));
  assert.equal(data(page,'model').title,payload);
  assert.deepEqual(data(page,'model').history,{cursor:0,entries:[]});
  assert.equal(data(page,'profile').frames[0].note,payload);
  assert.deepEqual(original,source);assert.equal(marked[0].note,payload);
  assert.deepEqual(data(takeLabDocument(source),'profile'),{});
});

test('失跟、闭眼与独立采样空档只合并相同区间，载入其他录制不覆盖原始工程',()=>{
  const model=labProject(fox()),before=structuredClone(model),recording=openTake(model,rows);
  const fixed=repairTake(recording,request);
  assert.deepEqual(takeMarks(recording.report),[
    {label:'失跟 · 闭眼',range:[.25,.5],anchors:[.2,.55]},
    {label:'采样空档',range:[.65,.95]},
    {label:'闭眼',range:[.95,1.05]}
  ]);
  const next=openTake(fixed.model,rows),patched=repairTake(next,request);
  assert.equal(next.summary.id,'take2');assert.equal(patched.summary.id,'repair2');
  assert.deepEqual(model,before);
  assert.equal(sampleAuthoredMotion(recording.model,.35).blink,1);
  assert.equal(sampleAuthoredMotion(fixed.model,.35).blink,0);
  const session=documentSession(JSON.parse(JSON.stringify(fixed.model)));
  session.dispatch({op:'undo'});assert.deepEqual(session.model.animation,recording.model.animation);
  session.dispatch({op:'undo'});assert.deepEqual(session.model.animation,model.animation);
});

test('等待、校准和无输入均可定位，只有失跟段给出可用锚点',()=>{
  const sample=structuredClone(rows);
  sample[0].tracking='waiting';sample[1].tracking='calibrating';sample[2].tracking='tracked';
  sample[18].tracking='idle';
  const notes=takeMarks(openTake(labProject(fox()),sample).report);
  assert.deepEqual(notes.map(n=>n.label),['等待信号','校准','失跟 · 闭眼','采样空档','闭眼','无输入']);
  assert.deepEqual(notes.filter(n=>n.anchors).map(n=>n.anchors),[[.2,.55]]);
});

test('回编按实测时长延长主轴，错误帧或未录制轨不会替换现有对照',()=>{
  const model=labProject(fox()),long=rows.map(row=>({...row,time:row.time*100}));
  const recording=openTake(model,long),before=structuredClone(recording.model);
  assert.equal(recording.duration,120);assert.equal(recording.model.animation.duration,120);
  assert.throws(()=>repairTake(recording,{...request,channels:['pitch']}),/录制中的面部参数/);
  assert.throws(()=>repairTake(recording,{...request,to:140}),/录制时段/);
  assert.throws(()=>openTake(model,[{time:0,pose:{}},{time:1,pose:{}}]),/没有匹配/);
  assert.throws(()=>takeLabDocument(model,undefined,request),/原始录制/);
  assert.throws(()=>takeLabDocument(model,[rows[1],rows[0]]),{at:'take.frames[1]'});
  assert.deepEqual(recording.model,before);
});
