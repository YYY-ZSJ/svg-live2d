import test from 'node:test';
import assert from 'node:assert/strict';
import {at,unit} from './geometry.mjs';
import {compactSurface} from './batch-mesh-range.mjs';
import {filterGuard} from './batch-solid.mjs';
import {batchGeometry} from './batch-geometry.mjs';
import {bindStamps,stampGeometry} from './batch-references.mjs';
import {frameLayout,writeSurfaces,readSurfaces} from './batch-frame.mjs';

function drawing(layer){
  let id=0,bound;
  const uploads=[];
  const gpu=batchGeometry({
    createBuffer:()=>id++,bindBuffer:(target,i)=>bound=i,enableVertexAttribArray(){},vertexAttribPointer(){},
    bufferData(){},bufferSubData:(target,start,data,i,n)=>uploads[bound]=[...data.slice(i,i+n)]
  },{layers:[layer],tinted:false});
  return (m,coords,opacity)=>{
    gpu.begin(1);gpu.draw(0,layer,m,coords,layer.uv,[0,0,100,100],null,opacity);
    const stats=gpu.upload();
    assert.equal(stats.vertices,layer.positions.length);
    assert.equal(stats.triangles,layer.indices.length/3);
    return uploads[0];
  };
}

const rect=()=>({positions:[[-4,-7],[5,-7],[5,8],[-4,8]],uv:[[0,0],[1,0],[1,1],[0,1]],indices:[0,1,2,0,2,3]});
const view=[.32,.05,-.101,-.48,100.72,251];
test('R05 · stamp stream preserves authored order and applies brush, instance, actor and opacity exactly once',()=>{
  const layer=rect(),placements=Array.from({length:521},(_,j)=>({
    matrix:[.8+Math.sin(j),.25,-.33,.43-j*.02,j*.6,j*-.28],alpha:(j%73)/72}));
  layer.stamps={placements};
  const rest=layer.positions;
  stampGeometry(layer);
  const brush=bindStamps(layer),draw=drawing(layer);
  for(const m of [unit,[1,0,-.3,1,-3,.45],[.7,-.4,-.4,-.7,12,-2]]){
    const expected=placements.flatMap(p=>rest.flatMap(q=>[...at(view,at(p.matrix,at(m,q))),p.alpha*.46]));
    assert.deepEqual(draw(view,brush(m),.46),[...new Float32Array(expected)]);
  }
});

test('R05 · read the right actor offset directly while nested inputs retain independent point pairs',()=>{
  const layer=rect(),records=Array.from({length:3},()=>({rest:layer.positions}));
  const nested=[{surface:records[0],outer:[{record:records[1]}]}],layout=frameLayout({records},nested);
  const data=new Float64Array(layout.stride*5),states=new Map(records.map(r=>[r,{}]));
  const draw=drawing(layer);
  for(let actor=0;actor<5;actor++){
    const source=new Map(records.map((r,j)=>[r,{alpha:.8,base:unit,matrix:null,points:r.rest.map(([x,y])=>[x+actor*.5+j,y*j])}]));
    writeSurfaces(layout,source,data,layout.stride*actor);
  }
  for(const actor of [4,0,3,2,1]){
    readSurfaces(layout,states,data,actor*layout.stride);
    for(const [j,r] of records.entries()){
      const points=states.get(r).points;
      if(j===2)assert.equal(points.data,data);
      else assert.ok(Array.isArray(points));
      const expected=r.rest.flatMap(([x,y])=>[...at(view,[x+actor*.5+j,y*j]),.8]);
      assert.deepEqual(draw(view,points,.8),[...new Float32Array(expected)]);
    }
  }
});

test('空白三角形剔除保留采样边、跨越墨迹的长边和原始顶点编号',()=>{
  const page={width:1024,height:512},region={x:64,y:80,width:500,height:350};
  const positions=[[1,2],[10,20],[45,45],[150,100],[141,101],[147,101],[240,228],[245,228],[245,240],[50,230],[250,75]];
  const uv=positions.map(([x,y])=>[(region.x+x)/page.width,(region.y+y)/page.height]);
  const indices=[0,1,2,3,4,5,6,7,8,9,10,6],ink=[160,100,175,110];
  const layer={positions,uv,indices,ink,page:0,region,mesh:true};
  const untouched=structuredClone(layer),nested={...layer,outer:[{}]};
  compactSurface(nested,[page],filterGuard(3));assert.equal(nested.indices,indices);
  compactSurface(layer,[page],filterGuard(3));
  assert.deepEqual({positions,uv,indices,ink,page:0,region,mesh:true},untouched);
  assert.deepEqual(layer.vertexIds,[3,4,5,6,9,10]);
  assert.deepEqual(layer.indices,[0,1,2,4,5,3]);
  assert.deepEqual(layer.uv,layer.vertexIds.map(i=>uv[i]));
  const draw=drawing(layer);
  const posed=positions.map(([x,y],i)=>[x+7*i,3*y-i]);
  const packed=new Float64Array([99,101,103,107,...posed.flat(),719,823]);
  const expected=coords=>[...new Float32Array(layer.vertexIds.flatMap(i=>[...at(view,coords[i]),.75]))];
  assert.deepEqual(draw(view,posed,.75),expected(posed));
  assert.deepEqual(draw(view,{data:packed,offset:4,length:positions.length},.75),expected(posed));
  assert.deepEqual(draw(view,layer.positions,.75),expected(positions));
});

test('动态轮廓分片保留原始点序，即使静止稿无着墨元数据',()=>{
  const layer={...rect(),mesh:true,surface:{skin:{mesh:{triangles:[[0,1,2],[0,2,3]]}}}};
  const all=layer.positions;
  compactSurface(layer,[],filterGuard(3));assert.equal(layer.positions,all);
  layer.indices=[2,3,0];
  compactSurface(layer,[],filterGuard(3));
  assert.deepEqual(layer.indices,[1,2,0]);
  assert.deepEqual(layer.vertexIds,[0,2,3]);
  assert.deepEqual(drawing(layer)(unit,all,1),[...all[0],1,...all[2],1,...all[3],1]);
});
