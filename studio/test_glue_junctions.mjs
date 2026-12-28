import test from 'node:test';
import assert from 'node:assert/strict';
import {at} from './geometry.mjs';
import {materialSamples} from './ai-weights-plan.mjs';
import {prepareEdit} from './ai-task.mjs';
import {documentSession} from './model.mjs';
import {knot} from './examples/glue-corner.mjs';
import {solveJunctions} from './glue-junctions.mjs';

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' ≠ '+b);
const pieces=['sleeve','clasp','wrist'];
function inspect(model){
  const sample=materialSamples(model,new Set(model.rig.skins.map(s=>s.id)));
  return time=>{
    let report;
    const rows=sample(time,frame=>{
      assert.deepEqual(frame.folded,{});
      report=frame.sharedEdges;
    });
    const points=pieces.map(id=>{
      const {state}=rows.find(r=>r.skin.target===id);
      return state.points.map(p=>at(state.base,p));
    });
    return {points,report,y:points.map(row=>row[0][1]-112)};
  };
}

function chain(a=.5,b=.5){
  const m=knot(),[ab,bc,ca]=m.rig.sharedEdges;
  ab.sourceWeights[0]=a;ab.targetWeights[0]=1-a;
  bc.sourceWeights[0]=b;bc.targetWeights[0]=1-b;
  ca.weights=[0,1];
  return m;
}

test('三片共扣 · 6 种排列保留一致几何，99:1 和 1:99 极差同样不裂，优先比成环矛盾单独定位',()=>{
  for(const m of [knot(),chain(.99,.01)]){
    const rows=m.rig.sharedEdges,conflicting=!rows[2].weights;
    let original;
    for(const order of [[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]]){
      m.rig.sharedEdges=order.map(i=>rows[i]);
      const now=inspect(m)(.625);
      original??=now;
      assert.deepEqual(now,original);
      for(const y of now.y)near(y,12);
      for(const seam of Object.values(now.report)){
        near(seam.finalGapPx,0);near(seam.residualErrorPx,0);
        assert.deepEqual(seam.priorityConflict,conflicting?{id:'CA',station:0}:undefined);
      }
    }
  }
});

test('松开时只剩独立两片，零附近连续。只松中心，保留外端和硬主导端',()=>{
  for(const pinned of [false,true]){
    const m=chain(pinned?1:.5),bc=m.rig.sharedEdges[1];
    m.rig.parameters.button={min:0,max:1,default:0};m.pose.button=0;
    m.animation.tracks={lift:[[0,1]],button:[[0,0,'linear'],[1,1]]};
    bc.parameter='button';bc.minimums=[0,1];
    const view=inspect(m);
    for(const t of [0,1e-10,.0001,.25,.9,1,.5,0]){
      const {y,report,points}=view(t);
      const common=pinned?0:6+6*t;
      near(y[0],common);near(y[1],common);near(y[2],24-t*(pinned?24:12));
      assert.deepEqual(points[1][2],points[2][1]);
      near(report.BC.residualErrorPx,0);near(report.CA.residualErrorPx,0);
    }
  }
});

test('相斥固定端不漂移。紧扣一侧阻塞另一侧时，AI 给出实际受阻接缝的截点与峰值时刻',()=>{
  const m=chain(1,0),view=inspect(m),{y,report}=view(.625);
  assert.deepEqual(y,[0,12,24]);
  near(report.AB.residualErrorPx,Math.hypot(4,12));
  assert.equal(report.AB.junctionIssue.cause,'fixed');
  const s=documentSession(m);
  const trial=(session,seam)=>prepareEdit(session,{weights:{seam,fps:8,strict:true}});
  assert.throws(()=>trial(s,{id:'BC',weight:1}),e=>e.hint.includes('固定')&&e.message.includes('0.625 秒的截点 0'));
  const locked=chain();
  locked.rig.sharedEdges[2].weights=[.25,1];
  locked.rig.sharedEdges[0].weights=[0,1];
  const b=documentSession(locked),old=structuredClone(b.model);
  assert.throws(()=>trial(b,{id:'AB',weight:1}),e=>e.at==='weights.seam'&&e.hint.includes('闭环')&&
    e.message.includes('CA 在 0.625 秒的截点 0')&&e.message.includes('18.97367'));
  assert.deepEqual(b.model,old);
});

test('A 随 AB 满扣先移动，随后在半扣 CA 中主导。写回 A 不得改变 B 和 C 的参照点',()=>{
  const m=chain(),[,bc,ca]=m.rig.sharedEdges;
  bc.weights=[0,1];ca.weights=[.5,1];
  ca.sourceWeights[0]=0;ca.targetWeights[0]=1;
  const result=inspect(m)(.625);
  assert.deepEqual(result.y,[3,3,12]);
  for(const seam of Object.values(result.report))near(seam.residualErrorPx,0);
});

test('三瓣绣扣 · 主导比修成 16:4:1，迁往二倍镜像件，复开逐点逐时刻比对与整笔撤销',()=>{
  const src=documentSession(knot()),dest=documentSession(knot({mirrored:true,scale:2}));
  const fix=prepareEdit(src,{weights:{seam:{id:'CA',priority:[1/17,.5]},strict:true,fps:8}});
  const {before,after}=fix.result.weights.seam;
  assert.deepEqual(before.priorityConflict,{id:'CA',station:0,time:0});
  assert.equal(after.priorityConflict,undefined);
  src.dispatch(fix.command);
  const parts=Object.fromEntries(pieces.map(id=>[id,id])),old=structuredClone(dest.model);
  const {command,result}=prepareEdit(dest,{transfer:{from:src.model,parts,mirror:true,create:true,motion:'main',play:true}});
  assert.equal(result.transfer.seams,3);
  dest.dispatch(command);
  const reopened=documentSession(JSON.parse(JSON.stringify(dest.model)));
  const left=inspect(src.model),right=inspect(reopened.model),saved=structuredClone(reopened.model);
  for(const y of left(.625).y)near(y,24/7);
  for(let i=0;i<=128;i++){
    const a=left(i/128),b=right(i/128);
    for(const s of Object.values(b.report)){near(s.residualErrorPx,0);near(s.finalGapPx,0);}
    for(const [j,row] of a.points.entries())for(const [k,[x,y]] of row.entries()){
      const [u,v]=b.points[j][k];
      near(u,2*(224-x));near(v,2*y);
    }
  }
  reopened.dispatch({op:'undo'});
  assert.deepEqual(reopened.model.rig,old.rig);assert.deepEqual(reopened.model.animation,old.animation);
  reopened.dispatch({op:'redo'});
  assert.deepEqual(reopened.model.rig,saved.rig);assert.deepEqual(reopened.model.animation,saved.animation);
});

test('大交汇 · 两千点极差链、星状和闭环，无迭代残缝或优先比乘积溢出',()=>{
  const count=2048;
  for(const shape of ['chain','star','loop']){
    const points=Array.from({length:count},(_,i)=>[i,0]),list=[];
    for(let i=1;i<=count-(shape==='loop'?0:1);i++){
      const p=points[shape==='star'?0:i-1],q=points[i%count];
      list.push({p,q,id:String(i),station:0,amount:1,a:.01,b:.99,dx:0,dy:0});
    }
    solveJunctions(list);
    const center=shape==='chain'?1/98:shape==='star'?count*(count-1)/2/(count+98):(count-1)/2;
    for(const p of points)near(p[0],center);
  }
});
