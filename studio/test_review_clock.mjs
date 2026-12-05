import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewClock} from './review-clock.mjs';

test('operator time needs an explicit run, import and acceptance; undo, failures and pauses remain in the log',()=>{
  let n=0;const clock=reviewClock(()=>n,()=>new Date(n).toISOString());
  const source='ace5'.repeat(16), model={source:{sha256:source},title:'case',revision:1};
  const args={caseId:'holdout-1',operator:'automated-test',condition:'assisted',registeredSource:source};
  clock.begin({...args,operatorType:'automation'});clock.opened(model,'already-open');
  assert.throws(()=>clock.change('accepted','checked'),/重新打开/);clock.opened(model);
  n=10;clock.operation({op:'batch',commands:[{op:'structure.confirm',id:'hair'},{op:'structure.bind',id:'hair'}]},2);
  n=15;clock.operation({op:'structure.part',id:'bad'},2,false,'目标不存在');
  n=20;clock.change('pause','离开');n=80;clock.change('resume');
  n=100;clock.operation({op:'undo'},3);const result=clock.change('accepted','test fixture');
  assert.equal(result.elapsedMs,40);assert.equal(result.localDecisions,1);assert.equal(result.selfReportedHumanMs,null);
  assert.equal(result.events.find(e=>e.event==='failed').message,'目标不存在');
  const snapshot=clock.read();snapshot.events.length=0;assert.ok(clock.read().events.length>0);
  clock.begin({...args,operatorType:'human'});clock.opened(model);n=115;
  assert.equal(clock.change('incomplete','演练中止').selfReportedHumanMs,null);
});
