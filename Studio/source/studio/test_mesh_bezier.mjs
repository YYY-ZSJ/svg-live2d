import test from 'node:test';
import assert from 'node:assert/strict';
import {materialPathCompiler,drawMaterialPath,materialAffineWindow,simpleDiskBoundary} from './mesh-bezier.mjs';
import {pathSegments} from './path-data.mjs';
import {segmentPoint} from './path-topology.mjs';
import {at,unit} from './geometry.mjs';
import {regularCage} from './keyforms.mjs';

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

test('display coordinates retain the exact eight-place source convention across half steps and extreme scales',()=>{
  const values=[0,-0,Number.MIN_VALUE,1e-8,1e-6,1e9,1e21,Number.MAX_VALUE];
  for(const k of [0,1,4,123,1e8,1e8+1,1234567890,2**51-1,2**52-1,2**52,2**53]){
    const half=(k+.5)/1e8,delta=Number.EPSILON*half;
    values.push(half-delta,half,half+delta);
  }
  const pieces=values.map(v=>({type:'M',face:0,point:[v,-v]}));
  const reference=pieces.map(p=>'M'+p.point.map(x=>+x.toFixed(8)).join(' ')).join(' ');
  assert.equal(drawMaterialPath(pieces,[unit]),reference);
});

test('局部候选在极小和极大坐标下仍按原始面序处理共边、回程和闭合',()=>{
  for(const scale of [1e-120,1,1e9,1e145]){
    const grid=regularCage(0,0,100*scale,100*scale,10,10);
    const d='M'+[21*scale,20*scale]+'L'+[39*scale,20*scale]+'Z';
    const sides=()=>materialPathCompiler(grid)(d).map(p=>p.face);
    assert.deepEqual(sides(),[25,25,27,27,25,undefined]);
    grid.triangles.reverse();
    for(const tri of grid.triangles)tri.reverse();
    assert.deepEqual(sides(),[155,155,153,153,155,undefined]);
  }
});

test('跨区长笔触与局部试探共享原判据，失败后仍可复用编译器',()=>{
  const grid=regularCage(0,0,100,100,10,10);
  const draw=materialPathCompiler(grid),d='M41 40.6 C43 43.7 45 44.3 47 47.4Z';
  const first=draw(d);
  assert.deepEqual(first.filter(p=>p.points?.length===4).map(p=>p.face),[88,89,88,89]);
  assert.throws(()=>draw('M1 1 Q50 -100 99 1Z'),/笔触超出/);
  assert.throws(()=>draw('M-1 4 L20 22Z'),/笔触起点/);
  const across=draw('M2 2L98 98Z');
  assert.deepEqual(across[1].whole.faces,Array.from({length:10},(_,i)=>i*22));
  assert.deepEqual(draw(d),first);
});

test('mixed control points preserve both transform orders and spaces between commands',()=>{
  const transform=[1.15,.16,-.43,.97,-22.875,25.09],back=[.3,-.5,.5,1.2,7.125,56.8];
  const points=[[1.05,.075],[3.8,-32],[.105,4e-4],[-1e-5,7402]];
  const pieces=[{type:'M',point:points[0],face:0},{face:0,points},
    {face:0,points:points.slice(1)},{face:0,points:points.slice(2)},{type:'Z'}];
  const [a,b,c,d]=points.map(p=>at(back,at(transform,p)).map(x=>+x.toFixed(8)).join(' '));
  assert.equal(drawMaterialPath(pieces,[transform],back),'M'+a+' C'+b+' '+c+' '+d+' Q'+c+' '+d+' L'+d+' Z');
});
