import assert from 'node:assert/strict';
import test from 'node:test';
import {runAI} from './ai-cli.mjs';

const help=(...args)=>runAI(['help',...args]);

test('跨主题一次取字段或字段表，与逐条读取相同',async()=>{
  const queries=[
    'find --keys + pin --keys + motion --keys + svg --keys',
    'find table compact parts + motion example timing + pin one parts + svg example note',
    'keys --keys + timeline --keys + forms --keys',
    'keys edit curves notes + timeline settings newTake + motion save fresh edit + find query region',
    'asset spine + project.set example + rig --keys + pin'
  ];
  for(const query of queries){
    const expected={};
    for(const group of query.split(' + ')){
      const words=group.split(' ');
      expected[words[0]]=await help(...words);
    }
    assert.deepEqual(await runAI(['--help',...query.split(' ')]),expected);
  }
});

test('无效组、重复主题和无效字段都报错，避免悄悄漏回一项',async()=>{
  for(const query of ['+ pin one','pin one +','pin one + + keys bones','pin one + --find 标题'])
    await assert.rejects(help(...query.split(' ')),/单独查询/);
  await assert.rejects(help('keys','beats','+','keys','bones'),/keys 重复/);
  await assert.rejects(help('--find','标题','+','keys','bones'),/关键词/);
  for(const field of ['__proto__','constructor','--keys','missing'])
    await assert.rejects(help('pin','one','+','motion','save',field),/motion 没有.*可选/);
});

test('首访未命中的骨骼键、改标题和导片都能直接取到用例',async()=>{
  assert.deepEqual(await help('--find','bone-key'),await help('--find','骨骼关键帧'));
  const entry=await help('project.set','file','example','intent','use');
  assert.equal(entry.example.ops[0].op,'project.set');
  assert.ok(entry.example.ops[0].title);
  for(const word of ['改标题','标题','title'])
    assert.deepEqual(await help('--find',word),{total:1,op:'project.set',...entry});
  const {video}=await help('see','video');
  assert.match(video.command,/export-media \S+ \S+\.mp4 /);
  assert.match(video.use,/--frames/);
  for(const word of ['导片','导出视频','导出 MP4'])
    assert.deepEqual(await help('--find',word),{total:1,topic:'see',video});
});
