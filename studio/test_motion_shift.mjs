import test from 'node:test';
import assert from 'node:assert/strict';
import {blankProject} from './project-settings.mjs';
import {documentSession} from './model.mjs';

function fixture(){
  const m=blankProject('多轨',40,40);m.rig.parameters={a:{min:-5,max:5},b:{min:-5,max:5}};m.pose={a:0,b:0};
  m.animation={duration:2,tracks:{a:[[0,0],[.25,1,[.1,.2,.6,.7]],[.5,-1],[1,.4]],b:[[0,1],[.5,2],[1.5,1]]}};
  return documentSession(m);
}
test('a common delta slides multiple tracks atomically, preserves curves, and allows landing on a simultaneously vacated key',()=>{
  const s=fixture(),m=s.model,a=m.animation,old=structuredClone(a.tracks),items=[{name:'a',time:.25},{name:'a',time:.5},{name:'b',time:.5}];
  const cmd={op:'motion-keys-shift',items,dt:.25,dv:.5};
  const draft=s.preview(cmd);assert.deepEqual(a.tracks,old);s.dispatch(cmd);
  assert.deepEqual(a.tracks,draft.model.animation.tracks);
  assert.deepEqual(a.tracks.a,[[0,0],[.5,1.5,[.1,.2,.6,.7]],[.75,-.5],[1,.4]]);assert.deepEqual(a.tracks.b,[[0,1],[.75,2.5],[1.5,1]]);
  assert.equal(m.revision,1);s.dispatch({op:'undo'});assert.deepEqual(a.tracks,old);s.dispatch({op:'redo'});assert.deepEqual(a.tracks,draft.model.animation.tracks);
  const fresh=documentSession(JSON.parse(JSON.stringify(m)));assert.deepEqual(fresh.model.animation.tracks,a.tracks);
});
test('missing, duplicate, colliding, outside-range or stale edits leave every selected track intact',()=>{
  const s=fixture(),m=s.model,items=[{name:'a',time:.25},{name:'b',time:.5}],base={op:'motion-keys-shift',items,dt:.4};
  for(const edits of [{dt:1},{items:[...items,items[1]]},{items:[...items,{name:'b',time:.44}]},{dt:-1},{dv:7},{expectRevision:32}]){
    assert.throws(()=>s.dispatch({...base,...edits}));assert.equal(m.revision,0);
    assert.deepEqual(m.animation.tracks.b.map(k=>k[0]),[0,.5,1.5]);
  }
  s.dispatch({op:'motion-clip',id:'echo',duration:1,tracks:{a:[[.1,0],[.3,1]]}});
  assert.throws(()=>s.dispatch({op:'motion-keys-shift',clip:'echo',items:[{name:'a',time:.1}],dt:.2}),/相撞/);
  s.dispatch({op:'motion-keys-shift',clip:'echo',items:[{name:'a',time:.1}],dt:.1});assert.equal(m.animation.clips[0].tracks.a[0][0],.2);
});
