import assert from 'node:assert/strict';
import test from 'node:test';
import {readIssues} from './ai-issues.mjs';

const mesh={id:'shirt',code:'mesh-fold'};
const grip={id:'hand',code:'contact-gap'};
const faces=Array.from({length:800},(_,index)=>({index,areaRatio:index===402?-3:-1}));
const summary=[{...mesh,firstTime:.1,peakTime:1},{...grip,firstTime:.1,peakTime:.1}];
const frames=[{time:1,pose:{yaw:.8},issues:[{...mesh,faces}]},
  {time:.1,pose:{yaw:1},issues:[mesh,grip],contacts:[{id:'hand',a:[1,1],b:[1,2],error:1}]},
  {time:0,pose:{yaw:0},issues:[]}];
const report={passed:false,frames,summary};

test('原始记录和 AI 详报都可局部翻页，并保留总数',()=>{
  assert.equal(readIssues(report,{limit:1}).next,1);
  const page=readIssues({details:report},{cursor:1});
  assert.equal(page.total,2);assert.deepEqual(page.items,[summary[1]]);
  assert.equal(readIssues(report,{code:'contact-gap'}).total,1);
  assert.equal(readIssues(report,{id:'absent'}).total,0);
});

test('按峰值查最坏面、指定时间只给最近实测帧，保留接触坐标',()=>{
  const result=readIssues({details:report},{at:'peak',id:'shirt',params:['yaw']});
  assert.equal(result.time,1);assert.equal(result.items[0].worst.index,402);
  assert.equal(result.items[0].faceCount,800);assert.ok(JSON.stringify(result).length<270);
  assert.equal(readIssues(report,{at:.11}).time,.1);
  assert.equal(readIssues(report,{at:'first',id:'hand'}).contact.error,1);
  assert.throws(()=>readIssues(report,{at:'peak'}),/选中一个/);
  assert.throws(()=>readIssues(report,{at:1.1}),/诊断范围/);
  assert.throws(()=>readIssues({},{}),/--audit/);
  assert.throws(()=>readIssues(report,{at:0,params:['bad']}),/参数/);
});

test('绘制分组按方法和原因区分，计入连续时段，局部峰值取原生采样总面数',()=>{
  const draw={method:'bezier-paths',triangles:10,paths:9,nativePaths:2,sampledFaces:3,reason:'描边'};
  const rendering={coat:[
    {from:0,to:1,draw},{from:2,to:2,draw:{...draw,sampledFaces:16}},
    {from:3,to:3,draw:{method:'source-affine',triangles:10}}],
    cuff:[{from:3,to:3,draw:{triangles:2,method:'svg-sampling',reason:'引用'}}]};
  const sample={...report,rendering,frames:[...frames,{time:1.5,issues:[]},{time:2,issues:[{code:'evaluation-failed'}]}]};
  const q={kind:'rendering'},coat={...q,id:'coat'},native={...coat,method:'bezier-paths'};
  assert.equal(readIssues(sample,{...q,limit:1}).next,1);
  assert.equal(readIssues(sample,{...q,cursor:2}).items[0].reason,'引用');
  assert.equal(readIssues(sample,coat).total,2);
  const [group]=readIssues(sample,native).items;
  assert.equal(group.sampleCount,3);assert.equal(group.firstTime,1);assert.equal(group.peakTime,0);
  assert.equal(group.sampledFaces,16);assert.equal(readIssues(sample,{...native,at:'peak',params:['yaw']}).pose.yaw,0);
  assert.equal(readIssues(sample,{...coat,at:.11}).items[0].sampledFaces,3);
  assert.equal(readIssues(sample,{...q,at:2}).failed,true);
  assert.equal(readIssues(sample,{...q,at:2}).total,0);
  assert.equal(readIssues(sample,q).passed,false);assert.equal(readIssues(sample).total,2);
  assert.throws(()=>readIssues(sample,{...coat,at:'peak'}),/method/);
  assert.throws(()=>readIssues(report,q),/--report/);
  assert.throws(()=>readIssues(sample,{...q,code:'bad'}),/code/);
  assert.throws(()=>readIssues(sample,{method:draw.method}),/method/);
  assert.throws(()=>readIssues(sample,{kind:'renders'}),/kind/);
});
