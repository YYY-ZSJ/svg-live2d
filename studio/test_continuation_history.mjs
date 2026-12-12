import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {documentSession} from './model.mjs';
import {exclusiveContinuation} from './hair-continuation.mjs';
import {sourceFingerprint} from './source-identity.mjs';

const load=()=>JSON.parse(readFileSync(new URL('./examples/continuation-evidence/first-pass/candidates.svgrig.json',import.meta.url)));

test('an agent decision on a hidden strand retains the visible end evidence',()=>{
  const model=load(),s=documentSession(model),id=model.structure.connections[0].id;
  const cmd={op:'structure.connection',id,status:'confirmed',reviewer:'agent'};
  assert.throws(()=>s.dispatch(cmd),/依据/);
  s.dispatch({...cmd,note:'两侧端点的切线和线宽吻合，遮挡内为推定'});
  const {review}=model.structure.connections[0];
  assert.equal(review.source,'agent-review');
  assert.equal(review.visibleContours.length,2);
  assert.equal(review.sourceFingerprint,sourceFingerprint(model));
});

test('a withdrawal on an edited source does not refresh stale evidence; re-inference permits a new local decision',()=>{
  const m=load(),s=documentSession(m),original=structuredClone(m.structure),c=original.connections[0];
  const confirm={op:'structure.connection',id:c.id,status:'confirmed'},bind={op:'structure.bindConnection',id:c.id,root:'part'};
  s.dispatch({op:'batch',commands:[confirm,bind]});
  s.dispatch({op:'style',id:c.part,name:'opacity',value:'.87'});
  s.dispatch({...confirm,status:'candidate'});
  assert.throws(()=>s.dispatch(confirm),/过期/);
  const next={...original,sourceRevision:m.revision,sourceFingerprint:sourceFingerprint(m)};
  s.dispatch({op:'structure.import',value:next});
  s.dispatch({op:'batch',commands:[confirm,bind]});
  assert.equal(m.rig.curves.length,1);assert.equal(m.structure.connections[0].review.sourceFingerprint,next.sourceFingerprint);
});

test('old trace indices in another region and invalid imported geometry are diagnosed independently',()=>{
  const m=load(),s=documentSession(m),c=m.structure.connections[0];
  const other={...c,cubic:c.cubic.map(([x,y])=>[x+2,y])};
  assert.equal(exclusiveContinuation(c,other),false);
  const bad=structuredClone(m.structure);bad.connections[0].ends[0][1]=3;
  bad.sourceRevision=m.revision;
  assert.throws(()=>s.dispatch({op:'structure.import',value:bad}),/端点/);
  assert.deepEqual(m.structure.connections[0],c);
});
