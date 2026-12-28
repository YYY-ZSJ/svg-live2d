import test from 'node:test';
import assert from 'node:assert/strict';
import {rigMotionCheck} from './spine-motion-check.mjs';
import {refineNested} from './spine-nested.mjs';
import {slotColors,slotTimelines} from './spine-slot-keys.mjs';
import {pixelDelta} from './spine-proof.mjs';
import {unit} from './geometry.mjs';

test('一个部件仍有位移时，另一个部件丢失的非线性运动仍须拦截',()=>{
  const parts=['sleeve','cuff'].map((id,index)=>({
    id,bone:{index},region:{name:id},placement:{x:0,y:0,width:10,height:10},
    alpha:[{time:0,value:1}],colors:[{light:'ffffff',dark:'000000'}]
  }));
  const check=rigMotionCheck(parts,{frames:[{},{}]}),world=new Map([[0,unit],[1,unit]]);
  const points=new Map([[parts[1],[[0,0],[2,0],[0,2]]]]);
  check.sample(0,points,world);
  world.set(0,[1,0,0,1,32,24]);
  world.set(1,[1,0,0,1,35,24]);
  parts[1].alpha.push({time:.25,value:1});
  points.set(parts[1],[[35,24],[37,24],[35,26]]);
  check.sample(1,points,world);
  points.get(parts[1])[2]=[35,28];
  assert.throws(()=>check.sample(1,points,world),/cuff.*0.2500.*局部变形.*逐帧/);
});

test('双色静态值、动态单色和线性材质分别转换',()=>{
  const part={alpha:[],colors:[],proof:{data:new Uint8ClampedArray([255,128,64,255])}};
  const slot={},fixed=slotColors(part,[{tint:[-.6,1,.5,.8,0,0,.5]}],0);
  assert.deepEqual(fixed,{light:'33ff80',dark:'cc0000'});
  part.colors=[fixed,fixed];
  assert.deepEqual(slotTimelines(part,slot),{});
  assert.deepEqual(slot,{color:'33ff80ff',dark:'cc0000'});
  const linear=slotColors(part,[{material:{multiply:[.5,1,1],add:[0,0,0]}}],.3);
  assert.equal(linear.light,'bcffff');
  assert.equal(linear.dark,'bc0000');
  const flash={light:'ffffff',dark:'000000',time:0};
  part.colors=[flash,{...flash,time:1,light:'ff00ff'}];
  assert.deepEqual(slotTimelines(part,{}),{rgb:[{time:0,color:'ffffff'},{time:1,color:'ff00ff'}]});
});

test('父网格插值补点共享边，保留每个顶点的骨权重和原始工程',()=>{
  const vertices=[[0,0],[40,0],[40,40],[0,40]];
  const skin={mesh:{vertices,triangles:[[0,1,2],[2,3,0]]},vertexWeights:[{a:1},{a:1},{b:1},{b:1}]};
  const source=structuredClone(skin),out=refineNested(skin,vertices);
  assert.equal(out.vertices.length,25);
  assert.equal(out.skin.mesh.triangles.length,32);
  const center=out.vertices.findIndex(([x,y])=>x===20&&y===20);
  assert.deepEqual(out.skin.vertexWeights[center],{a:.5,b:.5});
  assert.deepEqual(skin,source);
});

test('对照忽略无色的透明底，捕获丢失覆盖',()=>{
  const a=[0,255,0,0,127,0,255,255],b=[255,0,0,0,127,0,255,0];
  const diff=pixelDelta(a,b,new Uint8ClampedArray(8));
  assert.deepEqual(diff,{mae:637/8,peak:255,pixelsOver16:1,visiblePixels:1});
});
