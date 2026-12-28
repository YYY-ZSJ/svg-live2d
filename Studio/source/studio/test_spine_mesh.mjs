import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {createSpineMesh} from './spine-mesh.mjs';

const chain=JSON.parse(readFileSync(new URL('./examples/chain-evidence/chain.svgrig.json',import.meta.url)));
const skin=chain.rig.skins[0],points=skin.mesh.vertices.map(([x,y])=>[x,-y]);
const region={name:'arm',width:76,height:33,left:22,top:-40};
const slotBone={index:1,matrix:[1,0,0,1,2,1]};
const elbow={index:2,matrix:[0,1,-1,0,6,-7]};
const bones=new Map([['limb-1',slotBone],['limb-2',elbow]]);
const setup=new Map([[1,slotBone.matrix],[2,elbow.matrix]]);

test('Spine 逐顶点权重归一化，变形仅修正移动后的剩余偏差',()=>{
  const {attachment,deform,addKey}=createSpineMesh({skin,region,points,bones,slotBone});
  assert.deepEqual(attachment.vertices.slice(0,9),[2,1,20,-41,.75,2,-33,-16,.25]);
  assert.deepEqual(attachment.uvs,[0,0,1,0,1,1,0,1]);
  addKey(0,points,setup);
  const world=new Map(setup).set(1,[1,0,0,1,6,1]);
  addKey(1,[[26,-43],points[1],points[2],[26,-73]],world);
  assert.deepEqual(deform,[{time:0},{time:1,vertices:[1,-3,-3,-1,0,0,0,0,0,0]}]);
});

test('Spine 无权重网格将内部点排在轮廓之后，变形按相同顺序重排',()=>{
  const vertices=[[60,-56],...points],triangles=[[1,2,0],[2,3,0],[3,4,0],[4,1,0]];
  const result=createSpineMesh({skin:{mesh:{vertices,triangles}},region,points:vertices,bones,slotBone});
  assert.equal(result.attachment.hull,4);
  assert.deepEqual(result.attachment.triangles.slice(0,3),[0,1,4]);
  result.addKey(0,[[63,-55],...points],setup);
  assert.deepEqual(result.deform[0].vertices,[0,0,0,0,0,0,0,0,3,1]);
});

test('Spine 拒绝越界贴图和失效骨骼',()=>{
  const args={skin,region,points,bones,slotBone};
  assert.throws(()=>createSpineMesh({...args,region:{...region,width:70}}),/超出/);
  assert.throws(()=>createSpineMesh({...args,bones:new Map()}),/骨骼/);
  assert.throws(()=>createSpineMesh(args).addKey(0,points,new Map()),/骨骼矩阵/);
});
