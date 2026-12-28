import test from 'node:test';
import assert from 'node:assert/strict';
import {cageStack,bindNested} from './batch-nested.mjs';
import {unit,at,invert,mul,triangleFrame} from './geometry.mjs';
import {regularCage,triangleArea} from './keyforms.mjs';
import {posedSurfacePoint} from './exposure-mesh.mjs';

function cage(size,offset){
  const mesh=regularCage(0,0,100,100,size,size);
  const basis=mesh.triangles.map(face=>invert(triangleFrame(face.map(i=>mesh.vertices[i]))));
  const posed=mesh.vertices.map(([x,y])=>{
    const w=Math.sin(Math.PI*x/100)*Math.sin(Math.PI*y/100);
    return [x+w*offset,y+w*offset*.6];
  });
  return {record:{skin:{mesh},basis,rootInverse:unit},state:{base:unit,matrix:null,points:posed},
    map:{source:mesh.vertices,triangles:mesh.triangles,svg:posed}};
}

function quad(records){
  const owner={id:'print',skin:{weights:{root:1}}};
  const positions=[[-10,-10],[110,-10],[110,110],[-10,110]];
  return {owner,positions,uv:positions.map(p=>p.map(v=>(v+10)/120)),indices:[0,1,2,0,2,3],
    ...cageStack({},[])([...records,owner])};
}

function check(shape,expected){
  const {positions,indices,uv}=shape;
  let area=0,peak=0;
  for(let i=0;i<indices.length;i+=3){
    const ids=indices.slice(i,i+3);
    area+=Math.abs(triangleArea(...ids.map(j=>positions[j])))/2;
    const center=values=>[0,1].map(k=>ids.reduce((n,j)=>n+values[j][k]/3,0));
    const point=center(positions),target=expected(center(uv).map(v=>120*v-10));
    peak=Math.max(peak,Math.hypot(point[0]-target[0],point[1]-target[1]));
  }
  assert.ok(Math.abs(area-10000)<1e-6,'父网格内出现空洞或重叠 '+area);
  assert.ok(peak<1e-8,'材料内点映射误差 '+peak);
}

test('GPU 先切开内层再过外层，三角形内部的 UV 与双重材料采样一致',()=>{
  const outer=cage(4,13),inner=cage(3,-8),layer=quad([outer.record,inner.record]);
  const base=[-1,0,0,1,100,0],owner={alpha:1,matrix:base};
  const states=new Map([[outer.record,outer.state],[inner.record,inner.state],[layer.owner,owner]]);
  const project=bindNested(layer,states);
  check(project(),p=>posedSurfacePoint(outer.map,posedSurfacePoint(inner.map,at(base,p))));
  inner.state.matrix=unit;
  check(project(),p=>posedSurfacePoint(outer.map,at(base,p)));
  outer.state.matrix=unit;
  assert.equal(project(),undefined);
  inner.state.matrix=null;
  check(project(),p=>posedSurfacePoint(inner.map,at(base,p)));
});

test('高密度裁切索引在反向、缩放、全隐藏和跨实例切换中只读共享',()=>{
  const mesh=cage(10,8),layer=quad([mesh.record]),local=[1.14,0,0,.98,-4,1];
  const owner={alpha:1,matrix:local},reflection=[-1,0,0,-1,100,100];
  const create=s=>bindNested(layer,new Map([[mesh.record,mesh.state],[layer.owner,s]]));
  const project=create(owner),other=create({alpha:1,matrix:reflection});
  const a=project(),saved=structuredClone(a.positions);
  check(a,p=>posedSurfacePoint(mesh.map,at(local,p)));
  check(other(),p=>posedSurfacePoint(mesh.map,at(reflection,p)));
  assert.deepEqual(a.positions,saved);
  owner.matrix=[1,0,0,1,-300,0];
  assert.equal(project().indices.length,0);
  owner.matrix=mul(reflection,local);
  check(project(),p=>posedSurfacePoint(mesh.map,at(owner.matrix,p)));
  owner.alpha=0;assert.equal(project(),undefined);
});
