import assert from 'node:assert/strict';
import test from 'node:test';
import path from 'node:path';
import {home} from './storage.mjs';
import {nativeGuide} from './ai-native-guide.mjs';
import {runAI} from './ai-cli.mjs';
import {assetGuide,assetHelp} from './interop-asset-guide.mjs';

const help=(...args)=>runAI(['help',...args]);

test('制作意图唯一命中时直接回字段，和按主题读取一致',async()=>{
  for(const [word,topic,key] of [
    ['成片定位','pick','frame'],['减点','mesh','simplify'],['跨网格先试','mesh','drift'],
    ['分件图','find','sheet'],['匿名绘片','find','unnamed'],['外圈','head','blink'],['非均匀网格','rig','targets'],
    ['鞋尖穿地','audit','support'],['分段锁足','audit','support'],['跟随绘片','contact','drawing'],['循环步态','keys','repeat'],['每轮位移','keys','repeat'],['按点号写回','svg','indices'],['遮眼','audit','watch'],['画面贡献','audit','watch'],['多点','audit','group'],['原画坐标审片','audit','space'],['批量改键','forms','scope'],
    ['去纸色','svg','unmatte'],['胶合','weights','seam'],['吸附','keys','snap'],['骨骼关键帧','keys','bones'],['按帧打键','keys','beats'],['延时拖尾','keys','beats'],
    ['控制柄','find','pointPage'],['下衬','pick','under'],['反向循环','dynamics','instance'],
    ['分区移点','svg','regions'],['轮廓键','svg','outline'],['查内孔','find','contours'],['查色差','scene','pick'],['刚性件首笔','weights','grid'],['迁移接缝','transfer','seams'],['曲线手柄','svg','points'],
    ['保留原发梢惯性','performance','pendulums'],['按帧查邻近键','find','frame'],
    ['临时试力','dynamics','isolate'],['SpInE 绘序','asset','spine']
  ]){
    const part=await help(topic,key);
    assert.deepEqual(await help('--find',word),{total:1,topic,...part},word);
    assert.deepEqual(Object.keys(part),[key]);
  }
  assert.deepEqual(await help('asset'),assetHelp);
  assert.deepEqual(await help('asset','spine'),{spine:assetGuide('spine')});
});

test('字段表、多字段和原生命令可以独立查询',async()=>{
  for(const topic of ['weights','keys','motion-layer']){
    const full=await help(topic),keys=Object.keys(full);
    assert.deepEqual(await help(topic,'--keys'),keys);
    const [a,b]=keys;
    assert.deepEqual(await runAI(['--help',topic,b,a]),{[b]:full[b],[a]:full[a]});
  }
  for(const key of ['constructor','toString','__proto__','--keys'])
    await assert.rejects(help('weights','seam',key),/可选/);
});

test('多义词回可直接查询的路径，空结果、错误起点和多项参数明确区分',async()=>{
  const seams=await help('--find','接缝');
  assert.ok(seams.hits.includes('weights seam'));
  for(const hit of seams.hits)assert.ok(await help(...hit.split(' ')));
  const page=await help('--find','id');
  const next=await help('--find','id',String(page.next));
  assert.equal(page.hits.length,8);
  assert.equal(next.total,page.total);
  assert.ok(next.hits.length>0&&next.hits.every(hit=>!page.hits.includes(hit)));
  assert.ok((await help('--find','motion-layer')).hits.includes('motion-layer'));
  assert.deepEqual((await help('--find','未登记的帮助内容')).hits,[]);
  for(const parts of [[],[' '],['id','-1'],['id','1.5'],['id','9007199254740992'],['id','0','over']])
    await assert.rejects(help('--find',...parts),/关键词/);
});

test('原生操作按制作意图直达试算，每个配方都能在标明的原画上执行',async()=>{
  for(const [word,op] of [['重绑','skin.rebind'],['调序','reorder'],['批量','batch'],['旋转','transform.around'],['形变','form.set'],['滑块','slider.set'],['颜色','material-set'],['单键调色','material-key']]){
    const result=await help('--find',word);
    assert.deepEqual(result,{total:1,op,...nativeGuide[op]});
    result.example.ops.length=0;
    assert.ok((await help(op,'example')).example.ops.length);
  }
  for(const op of Object.keys(nativeGuide)){
    const {file,example}=await help(op);
    const result=await runAI([path.join(home,file),'do',JSON.stringify(example),'--brief']);
    assert.equal(result.mode,'preview',op);
    assert.ok(result.ok&&result.changed,op);
  }
});
