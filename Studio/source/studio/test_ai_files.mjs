import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {runAI} from './ai-cli.mjs';
import {mutateFile} from './storage.mjs';
import {modelingFixture} from './test_modeling_fixture.mjs';

const read=f=>JSON.parse(fs.readFileSync(f,'utf8'));
function fixture(t){
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'ai-commands-'));
  t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
  const make=f=>path.join(folder,f);
  const file=make('角色 1.json');
  fs.writeFileSync(file,JSON.stringify(modelingFixture()));
  const request=JSON.stringify({revision:0,values:{turn:25},paint:[{id:'paper',attrs:{fill:'#597'}}]});
  return {file,make,request,doIt:(...flags)=>runAI([file,'do',request,...flags])};
}

test('另存工程、命令和详情均保留输入，原生重放与新工程一致',async t=>{
  const {file,make,doIt}=fixture(t),out=make('out.json'),ops=make('ops.json'),report=make('report.json');
  const original=fs.readFileSync(file);
  const trial=await doIt();
  assert.equal(trial.mode,'preview');assert.equal(trial.commands,2);
  const saved=await doIt('--out',out,'--commands',ops,'--report',report);
  assert.equal(saved.base,0);assert.equal(saved.revision,1);assert.equal(saved.mode,'saved');
  assert.deepEqual(read(report).sources,['pose','paint[0].paper.fill']);
  assert.deepEqual(fs.readFileSync(file),original);
  mutateFile(file,read(ops));
  assert.deepEqual(read(file),read(out));
  assert.deepEqual(fs.readFileSync(file+'.bak'),original);
  await assert.rejects(doIt('--apply'),/版本冲突/);
  mutateFile(out,{op:'undo'});assert.equal(read(out).pose.turn,0);
});

test('原位操作保留备份，写入锁定后清理本次额外输出',async t=>{
  const {file,make,doIt}=fixture(t),out=make('ops.json');
  const original=fs.readFileSync(file);
  fs.writeFileSync(file+'.lock','occupied');
  await assert.rejects(doIt('--apply','--commands',out),/锁/);
  assert.equal(fs.existsSync(out),false);
  assert.deepEqual(fs.readFileSync(file),original);
  fs.unlinkSync(file+'.lock');
  const applied=await doIt('--apply','--commands',out);
  assert.equal(applied.mode,'applied');
  assert.equal(read(file).pose.turn,25);
  assert.deepEqual(fs.readFileSync(file+'.bak'),original);
});

test('拒绝覆盖、重名、遗漏参数、选项冲突和拼写错误',async t=>{
  const {file,make,doIt}=fixture(t),out=make('out.json');
  const original=fs.readFileSync(file);
  for(const args of [['--out',file],['--out',out,'--commands',out],['--out',out,'--apply'],['--out'],
    ['--out',out,'--out',out],['--apply','--report',file+'.bak'],['--sheet',make('missing/image.png')],
    ['--apply','--commands',file+'.lock'],['--apply','--apply'],['--brief','--brief'],['--aply']])await assert.rejects(doIt(...args));
  assert.deepEqual(fs.readFileSync(file),original);
  assert.equal(fs.existsSync(out),false);
  for(const args of [[file,'unknown'],['-','do','-'],[file,'find','{}','--apply']])await assert.rejects(runAI(args));
});

test('帮助可按题查，也可只取单条原生命令',async()=>{
  const intro=await runAI([]);assert.equal(typeof intro.topics.motion,'string');
  for(const topic of Object.keys(intro.topics)){
    const result=await runAI(['help',topic]);
    assert.ok(JSON.stringify(result).length>40,topic);
  }
  assert.equal((await runAI(['help','motion-layer'])).op,'motion-layer');
});
