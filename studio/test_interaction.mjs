import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {pathToFileURL} from 'node:url';
import {watchScout} from './example-watch.mjs';
import {home,pack} from './storage.mjs';
import {createInstance,loadModel} from './web-runtime.mjs';
import {interactionChoices,interactionProfile} from './interaction-profile.mjs';
import {interactionCommand,interactionDocument,interactionHelp} from './interaction-plan.mjs';
import {interactionController} from './interaction-runtime.mjs';

const example=name=>path.join(home,'examples',name);
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const crystal=example('crystal.svgrig.json');
const watch=watchScout();
const recipe=read(example('watch-interact.json'));
const profile=interactionProfile(watch,recipe);

test('现成工程不带计划时只给短候选，试算只回读所选参数',()=>{
  const choices=interactionCommand(crystal);
  assert.ok(choices.svg.includes('#eyes'));
  assert.ok(choices.svg.indexOf('#eyes')<choices.svg.indexOf('#native-path-1')||!choices.svg.includes('#native-path-1'));
  assert.equal(interactionChoices(watch).clips[0].events[0],'hit');
  const result=interactionCommand(crystal,example('crystal-interact.json'));
  assert.deepEqual(result.probe.values,{blink:1});
  assert.equal(result.preview,true);
  assert.deepEqual(result.pointer,['yaw','pitch']);
  assert.equal('probe' in profile,false);
  assert.doesNotThrow(()=>interactionProfile(read(crystal),interactionHelp.examples[0]));
  assert.doesNotThrow(()=>interactionProfile(watch,interactionHelp.examples[1]));
});

test('同一冻结角色共享数据，动作打断不影响另一实例的运动和穿戴',()=>{
  const model=loadModel(watch),events=[];
  const a=createInstance(model,{onEvent:e=>events.push(e)}),b=createInstance(model);
  const c=interactionController(a,profile);
  c.trigger('冰刃');c.trigger('挥剑');a.update(.3);b.update(.3);
  c.trigger('受击');a.update(.2);b.update(.2);
  assert.deepEqual(events.map(e=>e.type),['start','interrupt','start']);
  assert.deepEqual(c.sample(['stride']).values,{stride:b.observe().pose.stride});
  assert.deepEqual(c.sample().wear,['crimson','frost']);
  assert.deepEqual(b.previewWear().stack,['steel']);
  c.trigger('卸下');assert.equal(c.sample().point,null);
  assert.ok(b.attachment('blade'));
  a.dispose();b.dispose();
});

test('排队跨越两次命中，清层后不会再次触发',()=>{
  const hits=[];
  const a=createInstance(loadModel(watch),{onEvent:e=>{if(e.name==='hit')hits.push(e);}});
  const c=interactionController(a,profile);
  c.trigger('挥剑');c.trigger('追击');a.update(.96);
  assert.equal(hits.length,2);
  c.trigger('挥剑');a.update(.2);c.trigger('收势');a.update(.35);
  assert.equal(hits.length,2);
  a.dispose();
});

test('外部输入按原生量程校验，合并与超时释放独立',()=>{
  const model=loadModel(watch),a=createInstance(model);
  const config=interactionProfile(watch,{inputs:{侧头:'yaw',开口:'open'}});
  const c=interactionController(a,config);
  c.input({开口:.6},.1);c.input({侧头:-.55},2);
  assert.throws(()=>c.input({开口:.2,侧头:-10}),/范围/);
  assert.throws(()=>c.input({闭眼:.1}),/未知外部输入/);
  assert.throws(()=>c.trigger('不存在'),/未知互动动作/);
  a.update(.05);
  assert.deepEqual(c.sample(['open','yaw']).values,{open:.6,yaw:-.55});
  a.update(1.9);
  assert.deepEqual(c.sample(['open','yaw']).values,{open:0,yaw:-.55});
  a.dispose();
});

test('错误定位到计划中的动作或输入，不写半个网页',()=>{
  for(const [patch,at] of [
    [{hit:'#missing'},'.hit'],[{hit:'blade'},'.hit'],[{mix:-1},'.mix'],
    [{clip:'missing'},'.clip'],[{weight:1.2},'.weight'],[{track:-1},'.track'],
    [{mask:['stride']},'.mask'],[{hold:.2},'.hold'],[{wear:['steel','frost']},''],
    [{clear:0},'.clear'],[{javascript:'alert(1)'},'']
  ]){
    const spec={actions:[{name:'试',clip:'slash',...patch}]};
    assert.throws(()=>interactionProfile(watch,spec),e=>e.at==='actions[0]'+at);
  }
  assert.throws(()=>interactionProfile(watch,{point:'helmet'}),e=>e.at==='point');
  assert.throws(()=>interactionProfile(watch,{pointer:{x:'open',y:'open'}}),e=>e.at==='pointer.y');
  assert.throws(()=>interactionProfile(watch,{inputs:{开口:'open',喊叫:'open'}}),e=>e.at==='inputs.喊叫');
  const spec={pointer:true,probe:{steps:[['未知',.05]]}};
  assert.throws(()=>interactionCommand(crystal,JSON.stringify(spec)),e=>e.at==='probe.steps[0]');
});

test('只把用户文本当 JSON，普通发布不引入交互模块',()=>{
  const text='</script><script>alert("bad")</script>';
  const html=interactionDocument(watch,interactionProfile(watch,{hint:text,actions:[{name:text,clip:'slash'}]}));
  assert.equal(html.includes(text),false);
  assert.ok(html.includes('studio/interaction-page.mjs'));
  const release=pack(watch,'release');
  assert.equal(release.includes('studio/interaction-'),false);
  assert.equal(release.includes('interactionBar'),false);
});

test('新建 HTML 与 SDK 均拒绝覆盖，模块可直接载入，模型没有编辑历史',async t=>{
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'interact-'));
  t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
  const src=path.join(folder,'role.svgrig.json'),out=path.join(folder,'page.html'),sdk=path.join(folder,'game');
  const plan=example('watch-interact.json');
  fs.writeFileSync(src,JSON.stringify(watch));
  const made=interactionCommand(src,plan,out);
  assert.equal(made.bytes,fs.statSync(out).size);
  assert.equal(made.probe.events.at(-1).name,'hit');
  assert.throws(()=>interactionCommand(src,plan,out),/EEXIST|已存在/);
  assert.throws(()=>interactionCommand(src,plan,src),/interact/);
  interactionCommand(src,plan,'--sdk',sdk);
  assert.throws(()=>interactionCommand(src,plan,'--sdk',sdk),/EEXIST|已存在/);
  const url=name=>pathToFileURL(path.join(sdk,name)).href;
  const runtime=await import(url('web-runtime.mjs'));
  const controls=await import(url('interaction-runtime.mjs'));
  const m=read(path.join(sdk,'model.json'));
  assert.equal(m.history,undefined);
  const a=runtime.createInstance(runtime.loadModel(m));
  const c=controls.interactionController(a,read(path.join(sdk,'interaction.json')));
  c.trigger('冰刃');c.trigger('挥剑');a.update(.35);
  assert.deepEqual(c.sample(['stride']).point,made.probe.point);
  a.dispose();
});
