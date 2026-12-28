import assert from 'node:assert/strict';
import test from 'node:test';
import {originalPathPlan,drawMaterialPath,materialPathCompiler} from './mesh-bezier.mjs';
import {cageMotion} from './skin-surface.mjs';

const square={
  vertices:[[0,0],[10,0],[10,10],[0,10],[5,5],[10,5]],
  triangles:[[0,1,4],[1,5,4],[5,2,4],[0,4,3],[4,2,3]],
  refinements:[{vertex:4,from:[0,2],weights:[.5,.5]},{vertex:5,from:[1,2],weights:[.5,.5]}]
};
const posed=[[0,0],[10,0],[9,11],[0,10],[4.5,5.5],[9.5,5.5]];
const path='M1 2 C3 1 8 1 10 5 L7 8 Q4 9 1 2Z';

test('同一面上的细分、原面对角共边和外沿补点保留原始曲线分段',()=>{
  const coarse={vertices:square.vertices.slice(0,4),triangles:[[0,1,2],[0,2,3]]};
  const before=drawMaterialPath(materialPathCompiler(coarse)(path),cageMotion(coarse,posed.slice(0,4)).matrices);
  const plan=originalPathPlan(square),matrices=cageMotion(square,posed).matrices;
  assert.equal(drawMaterialPath(plan.compile(path),plan.project(matrices,posed)),before);
  assert.notEqual(drawMaterialPath(materialPathCompiler(square)(path),matrices),before);
  assert.equal(originalPathPlan(coarse),undefined);
});

test('原面和外沿的极小手修不可忽略。解除从属后的点仍参与真实表面',()=>{
  for(const i of [4,5]){
    const points=structuredClone(posed);
    points[i][0]+=1e-9;
    assert.equal(originalPathPlan(square).project(cageMotion(square,points).matrices,points),undefined);
    const mesh={...square,refinements:square.refinements.filter(row=>row.vertex!==i)};
    const plan=originalPathPlan(mesh);
    if(i===4)assert.equal(plan.project(cageMotion(mesh,points).matrices,points).length,4);
    else assert.equal(plan,undefined);
  }
});

test('大坐标下按原三角顶点位移判断，不能只比较矩阵系数',()=>{
  // 远端的独立顶点不应放大本地的舍入范围。
  const remote={...square,vertices:[...square.vertices,[1e9,1e9]]};
  const moved=structuredClone(posed);
  moved[4][0]+=1e-9;
  moved.push([1e9,1e9]);
  assert.equal(originalPathPlan(remote).project(cageMotion(remote,moved).matrices,moved),undefined);
  const large=points=>points.map(p=>p.map(v=>v*1e9));
  const mesh={...square,vertices:large(square.vertices)},plan=originalPathPlan(mesh);
  const points=large(square.vertices),matrices=cageMotion(mesh,points).matrices;
  assert.ok(plan.project(matrices,points));
  matrices[2][0]+=5e-10;
  assert.equal(plan.project(matrices,points),undefined);
  points[4][0]+=1e-5;
  assert.equal(plan.project(cageMotion(mesh,points).matrices,points),undefined);
});

test('动态笔触只复用同一网格和同一组控制点的切分。换网、镜像与失败后重试等价于重新切分',()=>{
  const a=materialPathCompiler(square),b=originalPathPlan(square).compile;
  const prior=[],id=[1,0,0,1,0,0],mirror=[-1,0,0,1,10,0];
  const stroke=(move=0,pull=0)=>'M1 2C2 1 '+(3+pull)+' 2 '+(4+move)+' 3s1 1 2 1h1v2q1 1 0 1t-1 0zM2 6h1v1h-1Z';
  const first=a(stroke(),id,prior),again=a(stroke(),id,prior);
  assert.equal(again[1],first[1]);
  for(const state of [stroke(0,.5),stroke(.2),path,stroke(),stroke(.1,-.5)]){
    for(const [compile,into] of [[a,id],[a,mirror],[b,mirror],[b,id],[a,id]]){
      assert.deepEqual(compile(state,into,prior),compile(state,into));
    }
  }
  assert.throws(()=>a(stroke().replace('h1v2','h20v2'),id,prior),/网格/);
  assert.deepEqual(a(stroke(),id,prior),a(stroke(),id));
});
