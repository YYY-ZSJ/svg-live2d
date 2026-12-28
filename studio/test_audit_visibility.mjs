import assert from 'node:assert/strict';
import test from 'node:test';
import {indexTree} from './document-read.mjs';
import {compareDrawing,watchPlan,watchSummary} from './audit-visibility.mjs';
import {readIssues} from './ai-issues.mjs';

const index=indexTree(['svg',{},['g',{id:'face'},['path',{id:'eye'}]],['g',{id:'baton'}]]);
const plan={ids:['eye'],front:'baton'};
test('检查目标与前景独立，未知选项和不合理阈值必须定位到原请求',()=>{
  assert.equal(watchPlan(undefined,index),undefined);
  assert.equal(watchPlan(plan,index),plan);
  for(const [change,field] of [
    [{ids:[]},'ids'],[{ids:['eye','eye']},'ids'],[{ids:['missing']},'ids[0]'],
    [{front:'missing'},'front'],[{front:'eye'},'front'],[{front:'face'},'front'],
    [{ids:['face'],front:'eye'},'front'],[{front:undefined,maxLoss:.2},'maxLoss'],
    [{maxLoss:NaN},'maxLoss'],[{maxLoss:1.01},'maxLoss'],[{minPixels:.1},'minPixels'],
    [{pixels:[0,720]},'pixels'],[{pixels:[20]},'pixels'],[{pixels:[8193,8193]},'pixels'],[{maxLost:0},'maxLost']
  ])assert.throws(()=>watchPlan({...plan,...change},index),{at:'audit.watch.'+field});
});

const gray=(...values)=>Uint8ClampedArray.from(values.flatMap(x=>[x,x,x,255]));
test('同处逐像素比较，新增亮边不可抵扣被遮挡的颜色，小于等于 8 级的变化忽略',()=>{
  const bg=gray(0,0,0,0,0,0),full=gray(0,255,92,8,0,50),clear=gray(100,0,100,8,0,100);
  assert.deepEqual(compareDrawing(full,bg,3,clear,bg),{pixels:3,loss:.5,box:[0,0,3,2]});
  assert.deepEqual(compareDrawing(full,bg,3),{pixels:3});
  const empty=Uint8ClampedArray.of(255,0,0,0),blank=Uint8ClampedArray.of(0,255,255,0);
  assert.deepEqual(compareDrawing(empty,blank,1,empty,blank),{pixels:0,loss:null});
  assert.deepEqual(compareDrawing(Uint8ClampedArray.of(255,0,0,7),blank,1),{pixels:0});
  assert.deepEqual(compareDrawing(Uint8ClampedArray.of(0,0,0,9),blank,1),{pixels:1});
});

test('即使没有设置门槛也能按绘片查峰值，无前景损失时选择贡献最少的时刻',()=>{
  const frames=[[4,null,8],[10,.7,6],[2,.1,1]].map(([pixels,loss,count],i)=>({
    time:i/2,issues:[],pose:{look:i/2},watch:[{id:'eye',pixels,loss,...loss&&{box:[1,1,2,2]}},{id:'rim',pixels:count,loss:0}]
  }));
  const watch=watchSummary({...plan,ids:['eye','rim']},frames,{width:30,height:15});
  assert.deepEqual(watch.items[0],{id:'eye',time:1,pixels:2,loss:.7,lossTime:.5,unmeasured:1,box:[1,1,2,2]});
  assert.deepEqual(watch.items[1],{id:'rim',time:1,pixels:1,loss:0});
  const report={summary:[],frames,watch,passed:true},request={kind:'watch',id:'eye',at:'peak',params:['look']};
  const result=readIssues(report,request);
  assert.deepEqual([result.time,result.pose.look,result.items],[.5,.5,[frames[1].watch[0]]]);
  assert.deepEqual(readIssues(report,{kind:'watch',limit:1}).next,1);
  assert.equal(readIssues(report,{...request,id:'rim'}).time,1);
  assert.equal(readIssues(report,{...request,at:'first'}).items[0].loss,null);
  assert.equal(readIssues(report,{id:'eye',at:.48}).watch.loss,.7);
  assert.throws(()=>readIssues({...report,watch:null},request),/watch/);
  assert.throws(()=>readIssues(report,{...request,id:undefined}),/选中一个绘片/);
  assert.throws(()=>readIssues(report,{...request,code:'mesh-fold'}),/code/);
});