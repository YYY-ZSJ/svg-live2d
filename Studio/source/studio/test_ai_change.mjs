import assert from 'node:assert/strict';
import test from 'node:test';
import {changePlan} from './ai-review.mjs';
import {readIssues} from './ai-issues.mjs';
import {runAI} from './ai-cli.mjs';

test('局部变化须有符合约束的双稿、帧窗口和像素尺寸',()=>{
  const model={animation:{duration:1}},clock={frames:[15,45],fps:60};
  const plan=(options,draft=model)=>changePlan(options,clock,model,draft);
  const limits={only:[20,40],minPeak:3,maxPixels:10,pixels:[420,200]};
  assert.deepEqual(plan(limits),{...clock,...limits,maxOutside:0});
  assert.equal(plan({maxPixels:0}).maxPixels,0);
  assert.equal(changePlan(undefined,{},model),undefined);
  assert.throws(()=>plan(limits,null),/--compare/);
  assert.throws(()=>changePlan(limits,{},model,model),/frames/);
  assert.throws(()=>changePlan(limits,{...clock,frames:[0,61]},model,model),/旧版/);
  for(const invalid of [null,{},[],{only:[14,30]},{only:[20,46]},{only:[20.1,40]},{only:[15,45]},
    {minPeak:0},{maxOutside:1},{maxPixels:-1},{maxPixels:5,minPeak:6},{minPeak:2.2},
    {minPeak:1,pixels:[1]},{minPeak:1,pixels:[0,2]},{minPeak:2,extra:4}])assert.throws(()=>plan(invalid));
});

test('画面对照只查实测输出帧，不拿补充的关键边界当图片',()=>{
  const change={range:[0,2],fps:2,peak:{time:.5,pixels:50}};
  const frames=[0,.43,.5,1].map(time=>({time,issues:[],pose:{blink:time}}));
  frames[0].change={frame:0,pixels:0};
  frames[2].change={frame:1,pixels:50,box:[20,30,10,5]};
  frames[3].issues.push({code:'evaluation-failed'});
  frames[3].change={frame:2,failed:true};
  const report={frames,change,passed:false,summary:[]};
  const query=options=>readIssues({details:report},{kind:'change',...options});
  assert.equal(query().items[0].peak.pixels,50);
  assert.equal(query({at:'first'}).items[0].frame,0);
  assert.deepEqual(query({at:'peak',params:['blink']}).items[0].box,[20,30,10,5]);
  assert.equal(query({at:.43,params:['blink']}).pose.blink,.5);
  assert.equal(query({at:1}).failed,true);
  assert.equal(query({at:1}).total,0);
  assert.throws(()=>query({code:'change-spill'}),/code/);
  assert.throws(()=>readIssues({...report,change:undefined},{kind:'change'}),/--report/);
});

test('口语查局部画面验收，一次返回一个可重用参数例子',async()=>{
  const {hits,samples}=await runAI(['help','--find','没动+窗外误改']);
  assert.deepEqual(hits,{'没动':['audit change'],'窗外误改':['audit change']});
  assert.equal(Object.keys(samples).length,1);
  assert.equal(samples['audit change'].example.change.maxOutside,0);
});
