import test from 'node:test';
import assert from 'node:assert/strict';
import {inverseSurfaceMap,materialPoint,materialRegions} from './exposure-mesh.mjs';

const source=[[0,0],[2,0],[2,2],[0,2]], svg=[[0,0],[3,0],[3,2],[0,1]];
const mesh={source,svg,triangles:[[0,1,2],[0,2,3]]};

test('inverse material coordinates agree at the seam and each sample has one owner',()=>{
  const cells=inverseSurfaceMap(mesh);
  assert.deepEqual(materialPoint(cells,[1.5,1]),[1,1]);
  assert.deepEqual(materialPoint(cells,[1.5,0]),[1,0]);
  const grid={x:0,y:0,w:2,h:2,step:1,inside:Array(4).fill(true)};
  const ids=materialRegions(cells,grid).flatMap(r=>r.ids);
  assert.deepEqual(ids.sort(),[0,1,2,3]);
  assert.throws(()=>materialRegions(cells,{...grid,x:-1}),/超出/);
  assert.throws(()=>materialPoint(cells,[10,10]),/之外/);
});

test('multi-valued, flipped and degenerate material maps reject completion',()=>{
  assert.throws(()=>inverseSurfaceMap(mesh,[0]),/折叠/);
  assert.throws(()=>inverseSurfaceMap({...mesh,svg:[[0,0],[1,0],[2,0],[0,2]]}),/退化/);
  const duplicate=mesh.svg.concat(mesh.svg.slice(0,3));
  const separate=mesh.source.concat([[3,0],[5,0],[5,2]]);
  assert.throws(()=>inverseSurfaceMap({source:separate,svg:duplicate,triangles:[[0,1,2],[4,5,6]]}),/重叠/);
});

test('穿过两条窄边但没有顶点落在内部的三角仍拒绝逆映射',()=>{
  const source=[[0,0],[10,0],[5,1],[14,0],[16,2],[13,2]];
  const svg=[[0,0],[10,0],[5,1],[5,-3],[5.5,4],[4.5,4]];
  const triangles=[[0,1,2],[3,4,5]];
  assert.throws(()=>inverseSurfaceMap({source,svg,triangles}),/重叠/);
});

test('共用一点需在同一材料位置，分离后允许不同位置',()=>{
  const source=[[0,0],[2,0],[0,2],[2,0],[4,0],[2,2]];
  const svg=structuredClone(source),triangles=[[0,1,2],[3,4,5]];
  const sample=()=>inverseSurfaceMap({source,svg,triangles});
  assert.deepEqual(materialPoint(sample(),[2,0]),[2,0]);
  source[3][0]=3;
  assert.throws(sample,/多个材料坐标/);
  svg[3][0]+=1e-6;
  assert.equal(sample().length,2);
});
