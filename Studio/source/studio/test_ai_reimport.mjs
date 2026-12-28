import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {documentSession} from './model.mjs';
import {indexTree,svgXml} from './document-read.mjs';
import {runAI} from './ai-cli.mjs';
import {home} from './storage.mjs';

const read=f=>JSON.parse(fs.readFileSync(f,'utf8'));
function temp(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ai-reimport-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return name=>path.join(dir,name);
}

test('改稿按配方解析路径。冲突只存诊断，重组、保留和补色后原绑定、历史与回放不变',async t=>{
  const file=temp(t),demo=name=>path.join(home,'examples','ai-arm.'+name);
  const original=file('拾星.json'),saved=file('换稿.json'),commands=file('指令.json'),report=file('冲突.json');
  await runAI([demo('svgrig.json'),'do',demo('rig.json'),'--out',original]);
  const old=read(original),raw=fs.readFileSync(original);
  const blocked=await runAI([original,'do',JSON.stringify({reimport:{from:demo('revised.svg')}}),
    '--apply','--commands',commands,'--report',report,'--brief']);
  assert.equal(blocked.ok,false);
  assert.equal(blocked.at,'reimport');
  assert.ok(blocked.reimport.newIds.includes('claw'));
  assert.ok(read(report).details.conflicts.some(c=>c.id==='hand'&&c.missing));
  assert.deepEqual(fs.readFileSync(original),raw);
  assert.ok(!fs.existsSync(commands)&&!fs.existsSync(original+'.bak'));
  const {reimport}=read(demo('revise.json'));reimport.from=demo('revised.svg');
  const trial=await runAI([original,'do',JSON.stringify({reimport}),'--brief']);
  assert.ok(trial.reimport.coverage.rows.some(row=>row.target==='sleeve'&&row.reason==='轮廓越过网格'));
  assert.deepEqual(fs.readFileSync(original),raw);
  const preview=await runAI([original,'do',demo('revise.json')]);
  assert.equal(preview.reimport.coverage,undefined);
  const result=await runAI([original,'do',demo('revise.json'),'--out',saved,'--commands',commands,'--brief']);
  assert.equal(preview.commands,3);
  assert.ok(result.mesh.extended);
  assert.ok(result.mesh.bounds[1]<result.mesh.before[1]);assert.deepEqual(preview.reimport,result.reimport);
  assert.equal(result.reimport.conflicts,0);
  assert.ok(result.reimport.automatic>0);
  const next=documentSession(read(saved)),base=documentSession(old);
  assert.deepEqual(next.index.get('sleeve').slice(2).map(n=>n[1].id),['shell','piping']);
  assert.deepEqual(next.index.get('hub'),base.index.get('hub'));
  assert.equal(next.index.get('seal')[1].fill,'#fff4ca');
  assert.ok(next.index.has('hand')&&!next.index.has('claw'));
  const sleeve=m=>m.rig.skins.find(s=>s.target==='sleeve');
  const {mesh,vertexWeights}=sleeve(base.model),updated=sleeve(next.model);
  assert.deepEqual(updated.mesh.vertices.slice(0,mesh.vertices.length),mesh.vertices);
  assert.deepEqual(updated.mesh.triangles.slice(0,mesh.triangles.length),mesh.triangles);
  assert.deepEqual(updated.vertexWeights.slice(0,mesh.vertices.length),vertexWeights);
  assert.deepEqual(next.model.animation,base.model.animation);
  const source=structuredClone(next.model.source);
  next.dispatch({op:'undo'});assert.deepEqual(next.model.source,base.model.source);
  next.dispatch({op:'redo'});assert.deepEqual(next.model.source,source);
  base.dispatch(read(commands));assert.deepEqual(base.model.source,source);
  assert.deepEqual(base.model.rig,next.model.rig);
  assert.deepEqual(fs.readFileSync(original),raw);
});

test('换稿 · 相同画面重写前袖坐标，保留双向缝合和旧网格，换色可单次撤销',async t=>{
  const file=temp(t),demo=name=>path.join(home,'examples','sewn-elbow',name);
  const input=file('已合袖.json'),art=file('换色.svg'),out=file('成品.json'),command=file('复放.json');
  await runAI([demo('start.svgrig.json'),'do',demo('answer.json'),'--out',input]);
  const old=read(input),svg=structuredClone(old.source.svg),index=indexTree(svg),fore=index.get('fore');
  for(const child of fore.slice(2))child[1].transform=fore[1].transform;
  delete fore[1].transform;
  index.get('fore-jewel')[1].fill='#598fd5';
  fs.writeFileSync(art,svgXml(svg));
  const revise=extra=>runAI([input,'do',JSON.stringify({reimport:{from:art,...extra}}),
    '--out',out,'--commands',command,'--brief']);
  const blocked=await revise({});
  assert.ok(blocked.reimport.issues.some(c=>c.id==='fore'&&c.reason.includes('keepSpace')));
  assert.ok(!fs.existsSync(out)&&!fs.existsSync(command));
  const done=await revise({keepSpace:['fore']});
  assert.deepEqual(done.reimport.kept,['fore']);
  assert.equal(done.reimport.coverage,undefined);
  assert.equal(done.commands,1);
  const s=documentSession(read(out)),replayed=documentSession(read(input));
  replayed.dispatch(read(command));assert.deepEqual(replayed.model.source,s.model.source);
  assert.equal(s.index.get('fore-jewel')[1].fill,'#598fd5');
  assert.equal(s.index.get('fore')[1].transform,indexTree(old.source.svg).get('fore')[1].transform);
  assert.deepEqual(s.model.rig,old.rig);assert.deepEqual(s.model.animation,old.animation);
  s.dispatch({op:'undo'});assert.deepEqual(s.model.source,old.source);
  s.dispatch({op:'redo'});assert.deepEqual(s.model.source,replayed.model.source);
});

test('自动编号变化需要逐层确认。分页、错稿、变更样式和不完整请求均保留原文件',async t=>{
  const file=temp(t),original=file('原稿.svg'),newArt=file('第二版.svg'),out=file('更新.json');
  const art=(x,n=10)=>'<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20">'+
    Array.from({length:n},(_,i)=>'<circle cx="'+(i+x)+'" cy="6" r="1"/>').join('')+'</svg>';
  fs.writeFileSync(original,art(0));fs.writeFileSync(newArt,art(2));
  const revise=(changes={})=>runAI([original,'do',JSON.stringify({reimport:{from:newArt,...changes}}),'--out',out]);
  const first=(await revise()).reimport,later=(await revise({cursor:first.next})).reimport;
  assert.equal(first.conflicts,10);assert.equal(first.next,8);
  assert.equal(later.issues.length,2);assert.equal(later.next,undefined);
  assert.match(first.issues[0].reason,/自动编号/);
  const accept=[...first.issues,...later.issues].map(r=>r.id);
  for(const bad of [{cursor:-1},{map:true},{skip:'x'},{skip:['x','x']},{skip:['x'],accept:['x']},
    {accept:['missing']},{from:file('错误.json')},{from:file('未知.svg')}]){
    await assert.rejects(revise(bad));
  }
  fs.writeFileSync(newArt,'<?xml-stylesheet type="text/css" href="style.css"?>'+art(2));
  await assert.rejects(revise({accept}),/外部样式/);
  fs.writeFileSync(newArt,art(2).replace('width="20"','width="21"'));
  await assert.rejects(revise({accept}),/画幅/);
  fs.writeFileSync(newArt,art(2).replace('cx="2"','onload="alert(1)"'));
  await assert.rejects(revise({accept}),/事件属性/);
  assert.ok(!fs.existsSync(out));
  fs.writeFileSync(newArt,art(2));
  assert.equal((await revise({accept})).ok,true);
  assert.equal(documentSession(read(out)).index.get(accept[0])[1].cx,'2');
  assert.equal(fs.readFileSync(original,'utf8'),art(0));
});
