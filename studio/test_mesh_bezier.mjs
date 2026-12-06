import test from 'node:test';
import assert from 'node:assert/strict';
import {materialPathCompiler,drawMaterialPath,materialAffineWindow,simpleDiskBoundary} from './mesh-bezier.mjs';
import {pathSegments} from './path-data.mjs';
import {segmentPoint} from './path-topology.mjs';
import {at,unit} from './geometry.mjs';

const mesh={vertices:[[0,0],[10,0],[10,10],[0,10]],triangles:[[0,1,2],[0,2,3]]};
const compile=materialPathCompiler(mesh);
const matrices=[unit,[.75,-.25,.25,1.25,0,0]];
const close=(a,b)=>assert.ok(Math.hypot(a[0]-b[0],a[1]-b[1])<2e-6,[a,b]);

test('a filled cubic crosses a shared diagonal three times and maps all subcurves continuously',()=>{
  // x increases linearly. y-x has roots at .2, .5, .8.
  const start=[1,.6],d='M1 .6 C3 3.7 5 4.3 7 7.4 L7 1Z';
  const source=pathSegments(d)[1],pieces=compile(d);
  const curves=pieces.filter(p=>p.points?.length===4);
  assert.deepEqual(curves.map(p=>p.face),[0,1,0,1]);
  const posed=pathSegments(drawMaterialPath(pieces,matrices)).filter(p=>p.type==='C');
  for(let i=0;i<curves.length;i++){
    const pts=curves[i].points,t0=(pts[0][0]-start[0])/6,t1=(pts.at(-1)[0]-start[0])/6;
    for(let n=0;n<=256;n++){
      const t=n/256,original=segmentPoint(source,t0+t*(t1-t0));
      close(segmentPoint(posed[i],t),at(matrices[original[1]>original[0]?1:0],original));
    }
  }
});

test('tangency, shared edges, relative quadratics, smooth controls and several filled subpaths',()=>{
  const pieces=compile('m1 2q2 0 4 4t3 2z M2 2l5 5h1z');
  assert.equal(pieces.filter(p=>p.type==='Z').length,2);
  const tangent=compile('M1 2 Q3 2 5 6 Z').filter(p=>p.points?.length===3);
  assert.equal(tangent.length,1);assert.equal(tangent[0].face,1);
  assert.ok(!drawMaterialPath(pieces,matrices).includes('NaN'));
  assert.throws(()=>compile('M1 2Q50 -20 8 6Z'),/网格/);
  assert.throws(()=>compile('M1 1A1 2 0 0 0 3 2Z'),/椭圆弧/);
});

test('unchanged primitives keep their relative source and do not acquire intersections from the cage',()=>{
  const d='m1 2q2 0 4 4t3 2z';
  const steady=drawMaterialPath(compile(d),[unit,unit]);
  assert.equal(steady,'m1 2 q2 0 4 4 t3 2 Z');
  // Closing an open path for fill must not shift the next relative moveto.
  const open=pathSegments(drawMaterialPath(compile('M1 1l2 2m1 1l2 0z'),[unit,unit]));
  assert.deepEqual(open.filter(s=>s.type==='M').map(s=>s.end),[[1,1],[4,4]]);
  // A source smooth cubic uses the original incoming handle even when the preceding curve was split.
  const smooth=pathSegments(drawMaterialPath(compile('M1 9C2 3 4 1 6 1s1 2 2 3z'),matrices));
  const last=smooth.filter(s=>s.type==='C'||s.type==='S').at(-1);
  close(last.c1,[8,1]);close(last.c2,[7,3]);close(last.end,[8,4]);
  const huge={...mesh,vertices:mesh.vertices.map(p=>p.map(x=>x*1e9))};
  const delta=5e-10,lift=[1-delta,-delta,delta,1+delta,0,0];
  const giant=drawMaterialPath(materialPathCompiler(huge)('M1e9 2e9L3e9 1e9Z'),[unit,lift]);
  close(pathSegments(giant)[0].end,at(lift,[1e9,2e9]));
});


test('a self-crossing rim, an annular mesh and disconnected meshes cannot render as one filled disk',()=>{
  const disk=simpleDiskBoundary(mesh);
  assert.ok(disk(mesh.vertices));assert.ok(!disk([[0,0],[10,10],[10,0],[0,10]]));
  const v=[...mesh.vertices,[3,3],[7,3],[7,7],[3,7]];
  const ring={vertices:v,triangles:[[0,1,5],[0,5,4],[1,2,6],[1,6,5],[2,3,7],[2,7,6],[3,0,4],[3,4,7]]};
  assert.ok(!simpleDiskBoundary(ring)(v));
  assert.ok(!simpleDiskBoundary({vertices:v,triangles:[[0,1,2],[4,5,6]]})(v));
});

test('a native paint needs the same motion throughout its footprint within the mesh',()=>{
  const grid={vertices:[],triangles:[]};
  for(let y=0;y<=3;y++)for(let x=0;x<=4;x++)grid.vertices.push([x,y]);
  for(let y=0;y<3;y++)for(let x=0;x<4;x++){
    const i=y*5+x;grid.triangles.push([i,i+1,i+6],[i,i+6,i+5]);
  }
  const move=[0,1,-1,0,7,-2],maps=grid.triangles.map((_,i)=>i%8<4?unit:move);
  assert.equal(materialAffineWindow(grid,[2.1,1.1,2.9,1.9])(maps),move);
  assert.equal(materialAffineWindow(grid,[1.1,1.1,1.9,1.9])(maps),unit);
  assert.equal(materialAffineWindow(grid,[1.8,1.1,2.1,1.9])(maps),null);
  assert.equal(materialAffineWindow(grid,[-.2,1,1,2]),null);
  assert.equal(materialAffineWindow(grid,[6,5,7,6]),null);
});
