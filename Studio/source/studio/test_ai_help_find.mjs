import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {runAI} from './ai-cli.mjs';
import {prepareEdit} from './ai-task.mjs';
import {documentSession} from './model.mjs';

const help=(...args)=>runAI(['help',...args]);
const find=(...args)=>help('--find',...args);

test('陌生稿由新建图形和画布尺寸找到可直接试算的命令，背景层可插到已有绘片前',async()=>{
  const {hits,samples,missing}=await find('新建图形+画布尺寸+viewBox+添加背景+vector');
  assert.equal(missing,undefined);
  assert.deepEqual(hits,{'新建图形':['create'],'画布尺寸':['svg canvas'],viewBox:['svg canvas'],
    '添加背景':['svg background'],vector:['create']});
  const session=documentSession(JSON.parse(readFileSync(new URL(samples.create.file,import.meta.url))));
  const src=structuredClone(session.model.source);
  const ops=[...samples['svg canvas'].do.ops,...samples['svg background'].do.ops,...samples.create.example.ops];
  const {draft,command}=prepareEdit(session,{ops});
  assert.deepEqual(draft.model.view,ops[0].view);
  assert.deepEqual(draft.model.source.svg.slice(2).map(n=>n[1].id),['paper','sky','guide','armature','air']);
  assert.equal(draft.model.source.svg.at(-1)[2][1].id,'breeze');
  session.dispatch(command);
  session.dispatch({op:'undo'});
  assert.deepEqual(session.model.source,src);
  assert.deepEqual(session.model.view,[0,0,180,120]);
});

test('同批装骨从新绘片开始，父骨的局部角度偏移与静止初值一致',async()=>{
  const {hits,samples}=await find('同批装骨+骨骼关键帧');
  assert.deepEqual(hits['同批装骨'],['svg draw']);
  const plan=samples['svg draw'].do;
  const session=documentSession(JSON.parse(readFileSync(new URL('examples/ai-arm.svgrig.json',import.meta.url))));
  const original=structuredClone(session.model);
  const {draft,command}=prepareEdit(session,plan);
  assert.deepEqual(session.model,original);
  assert.equal(draft.model.rig.skins.at(-1).target,'tuft');
  const rest=draft.model.rig.bones.at(-1);
  assert.equal(rest.angle,-90);
  const swing=draft.model.animation.propertyTracks.at(-1);
  assert.deepEqual(swing.keys.map(k=>k[1]),[-90,-78,-90]);
  session.dispatch(command);
  const reopened=documentSession(JSON.parse(JSON.stringify(session.model)));
  reopened.dispatch({op:'undo'});
  assert.deepEqual(reopened.model.source,original.source);
  assert.deepEqual(reopened.model.rig,original.rig);
  reopened.dispatch({op:'redo'});
  for(const key of ['source','rig','animation'])assert.deepEqual(reopened.model[key],draft.model[key]);
});

test('前置 create 依列表执行，原生 ops 仍按旧顺序，失败指向具体行',async()=>{
  const session=documentSession(JSON.parse(readFileSync(new URL('examples/ai-arm.svgrig.json',import.meta.url))));
  const group={tag:'g',id:'hollow',before:'guide'},part={parent:'hollow',tag:'circle',id:'ring',attrs:{r:'3'}};
  const create=[group,part],ops=[{op:'attr',id:'ring',name:'r',value:'8'}];
  const original=structuredClone(session.model);
  const one=prepareEdit(session,{create,ops});
  const two=prepareEdit(session,{ops:[...create.map(v=>({op:'create',...v})),...ops]});
  assert.deepEqual(one.command,two.command);
  assert.deepEqual(one.draft.model,two.draft.model);
  for(const bad of [{...part,id:'guide'},{...part,parent:'absent'},{...part,op:'delete'},{...part,extra:5}]){
    assert.throws(()=>prepareEdit(session,{create:[group,bad]}),{at:'create[1]'});
  }
  for(const bad of [null,[],false,group])assert.throws(()=>prepareEdit(session,{create:bad}),/create/);
  assert.throws(()=>prepareEdit(session,{ops:two.command.commands,rig:[{id:'a',root:[0,0],targets:['ring']}]}),/create/);
  assert.deepEqual(session.model,original);
});

test('原画补间、接替检查和渐变能合查短例，明确帧号和已存在的入口',async()=>{
  const query='闭眼断线+轮廓补间+成组新建+渐变+程序化绑定';
  const {hits,samples}=await find(query);
  assert.deepEqual(hits,{'闭眼断线':['audit lid'],'轮廓补间':['svg morph'],'成组新建':['forms targets'],
    '渐变':['gradient.set'],'程序化绑定':['svg fields']});
  assert.deepEqual(samples['audit lid'].example.frames,[398,412]);
  assert.equal(samples['svg morph'].do.paint[0].morph.ease,'upperLid');
  assert.ok(samples['forms targets'].do.forms[0].targets.length);
  assert.equal(samples['gradient.set'].example.ops[0].target,'lidHighL');
  assert.deepEqual(await find(query,'--keys'),{hits});
});

test('撤销、重做、重开合查只给一份历史操作说明，并提醒原位写入',async()=>{
  const {hits,samples}=await find('撤销+重做+重开');
  for(const key of ['撤销','重做','重开'])assert.deepEqual(hits[key],['edit history']);
  assert.deepEqual(Object.keys(samples),['edit history']);
  assert.match(samples['edit history'].command,/undo .*redo .*原位写入.*pack .*editor.*revision/);
});

test('合查问题独立匹配，保留原词和候选，按实际入口合并样例',async()=>{
  const query=' 眼白 + 标题 + title+导出 MP4+眼白+svg.insert ';
  const result=await find(query);
  assert.deepEqual(result.hits,{
    '眼白':(await find('眼白')).hits,'标题':['project.set'],title:['project.set'],'导出 MP4':['see video']});
  assert.deepEqual(result.missing,['svg.insert']);
  assert.deepEqual(result.samples,{
    'project.set':await help('project.set','file','example'),
    'see video':{command:(await help('see','video')).video.command}});
  const keys=await runAI(['--help','--find',query,'--keys']);
  assert.deepEqual(keys,{hits:result.hits,missing:result.missing});
  assert.deepEqual(await find('标题','--keys'),{hits:{标题:['project.set']}});
  assert.deepEqual(await find('svg.set+__proto__+svg.set'),{hits:{},missing:['svg.set','__proto__']});
});

test('轮廓、节拍、审片取短例，修改返回的样例不改变帮助',async()=>{
  const query='轮廓键+按帧打键+遮眼';
  const {samples}=await find(query);
  assert.deepEqual(samples,{
    'svg outline':{do:(await help('svg','outline')).outline.do},
    'keys beats':{keys:(await help('keys','beats')).beats.keys},
    'audit watch':{example:(await help('audit','watch')).watch.example}});
  samples['svg outline'].do.paint.length=0;
  assert.ok((await find('轮廓键')).outline.do.paint.length);
});

test('长列表按问题独立续查，保留单项空格交集和原字段合查',async()=>{
  const result=await find('id+SpInE 绘序+骨骼关键帧','--keys');
  const {total,hits,next}=await find('id');
  assert.deepEqual(result.more,{id:{total,next}});
  assert.deepEqual(result.hits.id,hits);
  assert.deepEqual(result.hits['SpInE 绘序'],['asset spine']);
  assert.deepEqual(result.hits['骨骼关键帧'],['keys bones']);
  const page=await find('id',String(result.more.id.next));
  assert.ok(page.hits.length&&page.hits.every(path=>!hits.includes(path)));
  assert.deepEqual(await help('pin','one','+','keys','bones'),{
    pin:await help('pin','one'),keys:await help('keys','bones')});
});

test('空问题、超限或连续命令保持明确错误，未登记的命令不冒充有效入口',async()=>{
  const terms='标题+导片+遮眼+眼白+分件图+胶合+轴向+体检';
  assert.equal(Object.keys((await find(terms,'--keys')).hits).length,8);
  for(const args of [['+标题'],['标题 +  + 导片'],['导片+'],[terms+'+添色'],
    ['标题+导片','1'],['id','4','--keys'],['轮廓键+骨轴','++']])
    await assert.rejects(find(...args),/关键词/);
  for(const op of ['svg.insert','svg.set'])await assert.rejects(help(op),/没有匹配.*--find/);
  await assert.rejects(help('find','table','parts','end','+','head','sample','examples'),/没有 end。可选.*ends/);
});

test('纸蝶的空词能定位，缩放、插入与变形保留操作和其他可能含义',async()=>{
  const {hits}=await find('轴向+骨轴+骨架+体检+显隐+缩放+插入+变形','--keys');
  for(const word of ['骨轴','骨架','轴向'])assert.ok(hits[word].includes('rig parts'));
  assert.deepEqual(hits.体检,['audit usage']);
  assert.ok(hits.变形.includes('form.set')&&hits.变形.includes('asset bindings'));
  assert.ok(hits.缩放.includes('form.key')&&hits.缩放.includes('keys reuse'));
  assert.ok(hits.显隐.includes('form.key')&&hits.显隐.includes('psd update'));
  assert.ok(hits.插入.includes('create')&&hits.插入.includes('material-key'));
  assert.ok((await find('遮挡')).hits.includes('audit watch'));
});

test('新增组和曲线、关键形透明度样例可合为单批，重开后撤销重做',async()=>{
  const {samples}=await find('添加+显示透明度');
  assert.equal(samples.create.file,samples['form.key'].file);
  const session=documentSession(JSON.parse(readFileSync(new URL(samples.create.file,import.meta.url))));
  const {source,rig}=structuredClone(session.model);
  const ops=Object.values(samples).flatMap(row=>row.example.ops);
  const {draft,command}=prepareEdit(session,{ops});
  assert.deepEqual(session.model.source,source);
  assert.deepEqual(session.model.rig,rig);
  session.dispatch(command);
  const saved=documentSession(JSON.parse(JSON.stringify(session.model)));
  const group=saved.model.source.svg.at(-1);
  assert.equal(group[1].id,'air');
  assert.equal(group[2][1].id,'breeze');
  assert.deepEqual(saved.model.rig.forms.at(-1).keys[0].value,{angle:28,opacity:.35,scale:[.8,1]});
  saved.dispatch({op:'undo'});
  assert.deepEqual(saved.model.source,source);
  assert.deepEqual(saved.model.rig,rig);
  saved.dispatch({op:'redo'});
  assert.deepEqual(saved.model.source,draft.model.source);
  assert.deepEqual(saved.model.rig,draft.model.rig);
});

test('首次问路按字段拿短例，重复请求合并，未命中只列建议',async()=>{
  const first=await help('--brief','group','+','timeline','+','svg','example','+','svg','note','+','head','files');
  assert.deepEqual(first.samples.group,(await help('group','file','example')));
  assert.deepEqual(first.samples.timeline,await help('timeline','--keys'));
  assert.deepEqual(first.samples['svg note'],(await help('svg','note')).note);
  const batch=await help('--brief','head','gaze','eyes','+','binding.set','+','audit','lid','+','head','gaze');
  assert.deepEqual(Object.keys(batch.samples),['head gaze','binding.set','audit lid']);
  assert.deepEqual(batch.samples['audit lid'],{example:(await help('audit','lid')).lid.example});
  assert.ok(batch.missing['head eyes'].includes('head blink'));
  const unknown=await help('--brief','__proto__','+','head','constructor','+','find','--keys');
  assert.deepEqual(unknown.samples.find,await help('find','--keys'));
  assert.ok(Object.hasOwn(unknown.missing,'__proto__'));
  assert.ok(Object.hasOwn(unknown.missing,'head constructor'));
  assert.deepEqual((await find('骨骼绑定+局部图层+视频导出+批查可切段号','--keys')).hits,
    {'骨骼绑定':['rig rigid'],'局部图层':['find sheet'],'视频导出':['see video'],'批查可切段号':['find cuts']});
  for(const args of [[],['+','head'],['find','+'],['head',...Array(8).fill('gaze'),'eyes']])
    await assert.rejects(help('--brief',...args),/--brief/);
});
