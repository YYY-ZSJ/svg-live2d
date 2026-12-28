import {test} from 'node:test';
import assert from 'node:assert/strict';
import {contactPlan} from './audit-contacts.mjs';
import {supportTimes,measurePair} from './audit-support.mjs';
import {readIssues} from './ai-issues.mjs';

const model={rig:{bones:[{id:'foot'}]},animation:{duration:2}};
function plan(b,extra={}){
  const a={bone:'foot',point:[0,0]};
  return contactPlan({contacts:[{id:'shoe',a,b,...extra}]},new Set(),model).contacts;
}

test('脚尖和鞋跟只检查单侧地面，矩形越界取到最近边的欧氏距离',()=>{
  const [left,right]=plan({maxY:38},{a:{bone:'foot'},points:[[10,37],[44,42]]});
  const measure=c=>measurePair(c,0,new Map(),r=>r.point);
  assert.deepEqual(measure(left),{a:[10,37],b:[10,37],code:'contact-bound'});
  assert.deepEqual(measure(right),{a:[44,42],b:[44,38],code:'contact-bound'});
  const [box]=plan({minX:3,minY:-10,maxY:-4});
  assert.deepEqual(measure(box).b,[3,-4]);
});

test('每段从实测首个接触点重新计位移，段间不约束，不可借用上个有效落点',()=>{
  const contacts=plan({fps:'30/1',hold:[[3,7],[18,24]]});
  assert.deepEqual(contacts[0].b.hold,[[.1,7/30],[.6,.8]]);
  assert.deepEqual(supportTimes([0,.5,.75,1],contacts),[0,.1,7/30,.5,.6,.75,.8,1]);
  const rests=new Map(),at=(time,x)=>measurePair(contacts[0],time,rests,()=>[x,42]);
  assert.equal(at(0,1),undefined);
  assert.equal(at(.1,8).since,.1);
  assert.deepEqual(at(7/30,10).b,[8,42]);
  assert.equal(at(.5,40),undefined);
  assert.throws(()=>at(.7,40),/未能取得/);
  assert.deepEqual(at(.6,48).b,[48,42]);
  assert.deepEqual(at(.8,47),{a:[47,42],b:[48,42],since:.6,code:'contact-slide'});
  assert.throws(()=>supportTimes([.1,.5],contacts),/覆盖/);
  assert.throws(()=>supportTimes([1,0],contacts),/顺序/);
});

test('拒绝倒序、相交、超长、混用坐标系以及无效边界和帧率',()=>{
  for(const b of [{hold:null},{hold:[[0,3]]},{hold:[[.5,1],[1,2]]},{hold:[[1,1]]},
    {hold:[[0,.5]],fps:24},{hold:[[0,1]],fps:0},{hold:[[0,1]],world:true},
    {minX:4,maxX:2},{minY:NaN},{maxY:2,miny:3},{world:[0,0],maxX:2}])
    assert.throws(()=>plan(b),e=>e.at?.startsWith('audit.contacts[0].b'));
  assert.throws(()=>plan({maxX:2},{a:{bone:'foot'},points:[[0,0,4,5]]}),{at:'audit.contacts[0].points'});
});

test('原始报告无需超过门限也能查出峰值、接触数和站立次数',()=>{
  const frames=[[0,0,0],[.25,.01,0],[.5],[.75,0,.75],[1,.02,.75]].map(([time,error,since])=>
    ({time,issues:[],contacts:error===undefined?[]:[{id:'sole',error,since}]}));
  const report={frames,passed:true,summary:[]},query={kind:'contacts',id:'sole'};
  const result=readIssues(report,query);
  assert.deepEqual(result.items,[{id:'sole',firstTime:0,sampleCount:4,peakTime:1,peakError:.02,holds:2}]);
  assert.equal(readIssues(report,{...query,at:'peak'}).items[0].since,.75);
  assert.equal(readIssues(report,{...query,at:.5}).total,0);
});