import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {materialSamples,weightTimes} from './ai-weights-plan.mjs';
import {queryWeights} from './ai-weights.mjs';
import {prepareEdit} from './ai-task.mjs';
import {posedSurfacePoint} from './exposure-mesh.mjs';
import {at} from './geometry.mjs';
import {documentSession} from './model.mjs';

const read=name=>JSON.parse(readFileSync(new URL('./examples/sewn-elbow/'+name+'.json',import.meta.url)));
const original=()=>read('start.svgrig');
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const serial=v=>JSON.parse(JSON.stringify(v));

function apply(session,request){
  const plan=prepareEdit(session,request);
  session.dispatch(plan.command);
  return plan.result;
}

function maps(rows){
  const result={};
  for(const {skin,state} of rows){
    result[skin.id]={source:skin.mesh.vertices,triangles:skin.mesh.triangles,svg:state.points.map(p=>at(state.base,p))};
  }
  return result;
}

// 在两道浅金滚边和中央深金线各自跨缝的六个原画单位内量转角。
function crease(upper,fore,y){
  const [a,b,c,d]=[[upper,114],[upper,120],[fore,0],[fore,6]].map(([m,x])=>posedSurfacePoint(m,[x,y]));
  assert.ok(distance(b,c)<1e-6);
  const x=b[0]-a[0],z=b[1]-a[1],u=d[0]-c[0],v=d[1]-c[1];
  return Math.abs(Math.atan2(x*v-z*u,x*u+z*v))*180/Math.PI;
}

function sweep(model){
  const sample=materialSamples(model,new Set(['upper','fore'])),times=weightTimes(model,{fps:60});
  let turn=0,minimum=Infinity,correction=0,faces=0;
  const anchors=[];
  for(const t of times){
    const rows=sample(t,frame=>{
      for(const id of ['upper','fore']){
        assert.ok(!frame.folded[id]?.length);
        const guard=frame.meshes[id].guard;
        assert.deepEqual(guard.unresolved,[]);
        minimum=Math.min(minimum,guard.minimumAfter);
        correction=Math.max(correction,guard.maxDisplacement);
      }
    });
    const {upper,fore}=maps(rows);
    faces+=upper.triangles.length+fore.triangles.length;
    for(const y of [-12.5,-4.5,11])turn=Math.max(turn,crease(upper,fore,y));
    for(const [mesh,x] of [[upper,-6],[upper,120],[fore,0],[fore,112]]){
      for(const y of [-18,0,18])anchors.push(posedSurfacePoint(mesh,[x,y]));
    }
  }
  return {anchors,summary:{times:times.length,faces,minimum,correction,turn}};
}

test('弧弯 · 先查询已有骨对，再调整切点距离，锁与既有共边配对分别保留',()=>{
  const s=documentSession(original()),{seam}=read('answer').weights;
  const query=queryWeights(s.model,{id:'upper',material:[100,10]});
  assert.deepEqual(query.joint,{bone:'elbow',span:64});
  apply(s,{weights:{seam:{id:seam.id,source:seam.source,target:seam.target}}});
  const baseline=sweep(s.model),old=serial(s.model.rig);
  const {weights}=apply(s,{weights:{joint:{id:'upper',span:80}}});
  assert.deepEqual(weights.joint.span,[64,80]);
  assert.ok(weights.joint.before.minimum<.061&&weights.joint.after.minimum>.2);
  old.skins[0].foldGuard.joint.span=80;
  assert.deepEqual(serial(s.model.rig),old);
  apply(s,{weights:{seam:{id:seam.id,radius:seam.radius}}});
  const actual=sweep(s.model);
  assert.ok(actual.summary.turn+5<baseline.summary.turn);
  assert.equal(actual.summary.correction,0);
  console.log({simple:baseline.summary,matched:actual.summary});
});

test('双向胶合 · 异构配边、局部补衬、再迁移，肩腕锁、动画及每次撤销与重做都可复验',()=>{
  const s=documentSession(original()),states=[serial(s.model)];
  for(const name of ['answer','repair','migrate']){
    const report=apply(s,read(name));
    if(name==='answer'){
      assert.equal(report.weights.seam.stations,9);
      assert.equal(report.weights.seam.added,6);
      assert.ok(report.weights.seam.before.gap>10);
      assert.ok(report.weights.seam.after.gap<1e-6);
    }
    if(name==='repair')assert.equal(report.commands,1);
    if(name==='migrate'){
      assert.equal(report.weights.seam.stations,13);
      assert.ok(report.mesh.rows.every(row=>!row.lost&&!row.maxWeightError));
    }
    states.push(serial(s.model));
  }
  assert.deepEqual(states[1].rig,states[2].rig);
  for(const state of states){
    assert.deepEqual(state.animation,states[0].animation);
    for(const before of states[0].rig.skins.slice(0,2)){
      const after=state.rig.skins.find(skin=>skin.id===before.id);
      for(const [bone,indices] of Object.entries(before.weightLocks))for(const index of indices){
        const p=before.mesh.vertices[index],i=after.mesh.vertices.findIndex(q=>distance(p,q)<1e-8);
        assert.ok(after.foldGuard.pins.includes(i)&&after.weightLocks[bone].includes(i));
        assert.deepEqual(after.vertexWeights[i],before.vertexWeights[index]);
      }
    }
  }
  const a=sweep(states[2]),b=sweep(states[3]);
  const anchorError=Math.max(...a.anchors.map((p,i)=>distance(p,b.anchors[i])));
  assert.ok(anchorError<1e-6,anchorError);
  console.log({migrated:b.summary,anchorError});
  const reopened=documentSession(serial(s.model));
  for(const index of [2,1,0,1,2,3]){
    reopened.dispatch({op:index<reopened.model.history.cursor?'undo':'redo'});
    for(const key of ['source','rig','animation'])assert.deepEqual(serial(reopened.model[key]),states[index][key]);
  }
});

test('制作台 · 已接合袖片再调弧弯并衬底，成品与独立配方相同，返修可单步撤销',()=>{
  const lesson=documentSession(original()),independent=documentSession(original());
  apply(lesson,read('join'));
  const joined=serial(lesson.model);
  const result=apply(lesson,read('finish'));
  assert.deepEqual(result.weights.joint.span,[64,80]);
  assert.ok(result.weights.joint.before.minimum<.061&&result.weights.joint.after.minimum>.2);
  assert.equal(lesson.model.history.cursor,joined.history.cursor+1);
  for(const name of ['answer','repair'])apply(independent,read(name));
  for(const key of ['source','rig','animation'])assert.deepEqual(serial(lesson.model[key]),serial(independent.model[key]));
  lesson.dispatch({op:'undo'});
  for(const key of ['source','rig','animation'])assert.deepEqual(serial(lesson.model[key]),joined[key]);
});

test('弧弯 · 与姿态修形共用一条请求，校验锚点，拒绝缺少绑定、非法跨度和额外字段',()=>{
  const s=documentSession(original()),unchanged=serial(s.model);
  const w=read('answer').weights;
  w.deform={id:'upper',at:.9,material:[60,0],radius:21,move:[.3,.15]};
  const {result}=prepareEdit(s,{weights:w});
  assert.ok(result.weights.final.error<1e-5&&result.weights.final.gap<1e-6);
  assert.equal(result.weights.final.folds,0);
  for(const joint of [{span:0},{span:105},{span:'80'},{span:80,bone:'elbow'}])
    assert.throws(()=>prepareEdit(s,{weights:{joint:{id:'upper',...joint}}}));
  assert.deepEqual(serial(s.model),unchanged);
  const unbound=original();
  delete unbound.rig.skins[0].foldGuard.joint;
  assert.throws(()=>prepareEdit(documentSession(unbound),{weights:{joint:w.joint}}),/没有已绑定/);
});
