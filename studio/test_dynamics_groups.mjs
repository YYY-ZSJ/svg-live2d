import test from 'node:test';
import assert from 'node:assert/strict';
import {blankProject} from './project-settings.mjs';
import {documentSession} from './model.mjs';
import {sampleMotion} from './motion-runtime.mjs';
import {springPlayhead} from './dynamics-solver.mjs';
import {physicsAt} from './dynamics.mjs';

const near=(a,b,tol=2e-9)=>assert.ok(Math.abs(a-b)<tol,a+' ≠ '+b);
function example(){
  const m=blankProject('多路输入',80,60);m.source.svg.push(['path',{id:'lock',d:'M0 0L8 40L16 0Z'}],['circle',{id:'gem',cx:2,cy:9,r:2}]);
  m.rig.parameters={a:{min:-4,max:8,default:2},b:{min:-2,max:2,default:0},strength:{min:0,max:1},third:{min:-5,max:5}};
  m.pose={a:2,b:0,strength:1,third:0};
  m.animation={duration:2.75,tracks:{a:[[0,2],[.9,8],[1.8,-4],[2.75,2]],b:[[0,-.5],[1.3,1.7,'step'],[2.75,-.5]],
    strength:[[0,.3,'linear'],[1,.9,'linear'],[2.75,.3]],third:[[0,0],[1.65,3],[2.75,0]]}};
  const s=documentSession(m);
  s.dispatch({op:'physics-group',id:'fabric',inputs:[{parameter:'a',gain:12,normalized:true},{parameter:'b',gain:-2,center:1}],strength:.7,strengthParameter:'strength'});
  for(const [id,target,driver,weight] of [['fringe','lock',null,.8],['pin','gem','third',.45]])
    s.dispatch({op:'physics-set',id,target,driver,group:'fabric',weight,root:[0,0],frequency:1.7,damping:.32,initial:'cycle',gain:1.1,limit:180});
  return s;
}
test('three independent normalized/relative/direct inputs superpose with a keyed group strength and distinct outputs',()=>{
  const s=example(),m=s.model,record=m.rig.physics[0],pose=t=>sampleMotion(m,t);
  // Independent comparison uses three separate single-input analytic spring solutions.
  const drivers=[t=>(pose(t).a-2)*2,t=>(pose(t).b-1)*-2,t=>pose(t).third];
  const clocks=drivers.map(f=>springPlayhead(record,m.animation.duration,f));
  for(const t of [0,.2,.71,1,1.9,2.7499,2.75,.135]){
    const [a,b,c]=clocks.map(clock=>clock.sample(t)),rows=physicsAt(m,t);
    for(const [i,row] of rows.entries()){
      for(const n of ['input','position','velocity'])near(row[n],a[n]+b[n]+(i?c[n]:0));
      near(row.weight,.7*(i?.45:.8)*pose(t).strength);
      near(row.unmixedOffset,row.position-row.input);
      near(row.offset,row.weight*row.unmixedOffset);
    }
  }
  const initial=physicsAt(m,0),end=physicsAt(m,m.animation.duration);
  for(const [i,r] of initial.entries())for(const k of ['input','position','velocity','offset'])near(r[k],end[i][k]);
  const previous=physicsAt(m,1.2);
  s.dispatch({op:'physics-group',id:'fabric',enabled:false});const muted=physicsAt(m,1.2);
  assert.ok(muted.every((value,i)=>value.offset===0&&value.velocity===previous[i].velocity&&value.unmixedOffset===previous[i].unmixedOffset));
  s.dispatch({op:'undo'});assert.deepEqual(physicsAt(m,1.2),previous);
  const reopened=documentSession(JSON.parse(JSON.stringify(m)));assert.deepEqual(physicsAt(reopened.model,1.2),previous);
  assert.throws(()=>s.dispatch({op:'physics-group-remove',id:'fabric'}),/输出绑定/);
  assert.throws(()=>s.dispatch({op:'physics-group',id:'fabric',inputs:[{parameter:'unknown',gain:1}]}),/输入/);
  assert.throws(()=>s.dispatch({op:'physics-group',id:'fabric',strengthParameter:'a'}),/范围/);
  assert.throws(()=>s.dispatch({op:'physics-set',id:'fringe',group:null}),/驱动/);
  assert.throws(()=>s.dispatch({op:'physics-set',id:'fringe',weight:1.01}),/输出/);
  assert.throws(()=>s.dispatch({op:'physics-group',id:'fabric',inputs:[{parameter:'b',gain:1},{parameter:'b',gain:2}]}),/重复/);
});
test('asymmetric normalization, endpoint centers and raw legacy input',()=>{
  const s=example(),m=s.model;
  s.dispatch({op:'physics-group',id:'fabric',inputs:[{parameter:'a',gain:8,center:6,normalized:true}]});
  for(const t of [0,.9,1.8]){
    const a=sampleMotion(m,t).a;
    near(physicsAt(m,t)[0].input,(a-6)/(a<6?10:2)*8*1.1);
  }
  s.dispatch({op:'physics-group',id:'fabric',inputs:[{parameter:'a',gain:8,center:8,normalized:true}]});
  near(physicsAt(m,.9)[0].input,0);
  s.dispatch({op:'physics-set',id:'fringe',group:null,driver:'a',weight:1});
  const old={...m.rig.physics[0]};delete old.group;delete old.weight;
  const single=springPlayhead(old,m.animation.duration,t=>sampleMotion(m,t).a).sample(.9942);
  const current=physicsAt(m,.9942)[0];for(const key of Object.keys(single))near(current[key],single[key]);
});
