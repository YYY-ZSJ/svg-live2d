import test from 'node:test';
import assert from 'node:assert/strict';
import {at} from './geometry.mjs';
import {makeSkeleton,restBoneFrames} from './skeleton.mjs';
import {riverDragon} from './example-river.mjs';
import {documentSession} from './model.mjs';
import {propertyKey} from './control-key.mjs';
import {createInstance,loadModel} from './web-runtime.mjs';

const bones=[
  {id:'base',x:6,y:7,angle:23,scaleX:-1.7,scaleY:.75,shear:11,length:30},
  {id:'a',parent:'base',x:12,y:7,angle:25,length:25},
  {id:'b',parent:'a',x:25,y:0,angle:-15,length:25},
  {id:'c',parent:'b',x:25,y:0,angle:3,length:25},
  {id:'tail',parent:'c',x:25,y:0,angle:0,length:1}
];
const rule={id:'r',type:'path',space:'world',rotate:'chainScale',bones:['a','b','c'],
  spacingMode:'percent',spacing:25,fitLast:true,guide:{vertices:[[100,40],[300,40]]}};
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,a+' ≠ '+b);
const atXY=(m,x,y)=>{close(m[4],x);close(m[5],y);};
const solve=(change={},projection)=>makeSkeleton({bones,constraints:[{...rule,...change}]})({},null,null,null,null,projection);
const rest=restBoneFrames(bones).world;

test('世界排布 · 非等比镜像父级下保持同帧参照，子骨不重复变形，尖端可交接',()=>{
  const {world}=solve();
  for(const [i,id] of ['a','b','c','tail'].entries())atXY(world.get(id),100+i*50,40);
  const half=solve({translateMix:.25,translateMixY:0,rotateMix:0});
  for(const [i,id] of rule.bones.entries()){
    const r=rest.get(id),m=half.world.get(id);
    atXY(m,.75*r[4]+.25*(100+i*50),r[5]);
    m.slice(0,4).forEach((v,k)=>close(v,r[k]));
  }
  const chain=solve({rotate:'chain',connect:true});
  for(const [i,id] of rule.bones.entries()){
    const tip=at(chain.world.get(id),[25,0]);
    atXY(chain.world.get(rule.bones[i+1]??'tail'),...tip);
  }
  const rotated=solve({angleBone:'base',angleOffset:30}).world.get('a');
  close(Math.atan2(rotated[1],rotated[0]),-Math.PI/6);
});

test('显示排布 · 从负缩放经过零到恢复，不向后续 IK 和绑定逆矩阵传递压扁的姿态',()=>{
  const chain=bones.slice(1).map((b,i)=>({...b,parent:i?bones[i].id:null,x:i?25:0,y:0,angle:0}));
  const path={...rule,space:'display',spacingMode:'length',spacing:0};
  const run=makeSkeleton({bones:chain,constraints:[path]});
  for(let i=-240;i<=240;i++){
    const scale=i/240;
    const {world,solvedWorld,projected}=run({},null,null,null,null,{a:{scaleX:scale}});
    for(const [j,id] of [...rule.bones,'tail'].entries()){
      atXY(world.get(id),100+j*25*Math.abs(scale),40);
      atXY(solvedWorld.get(id),j*25,0);
      assert.ok(projected.get(id).every(Number.isFinite));
      assert.ok(world.get(id).every(Number.isFinite));
    }
  }
});

test('整组路径 · 最终旋转、位置与轴权重可独立打键，发行实例随机取帧一致',()=>{
  const m=riverDragon(),s=documentSession(m);
  const c={...m.rig.constraints.find(c=>c.id==='swim'),space:'world',translateMixY:.25};
  s.dispatch({op:'constraint.set',value:c});
  for(const [t,w] of [[0,0],[2,1],[4,.3]])s.dispatch(propertyKey(m,'constraint',c.id,'translateMixY',t,w));
  const actor=createInstance(loadModel(m));
  const atTime=t=>actor.seek(t).modeling;
  const first=atTime(2),id=c.bones[0];
  atXY(first.bones[id],...first.paths.swim.targets[0].point);
  assert.equal(atTime(1).properties.constraints.swim.translateMixY,.5);
  const saved=atTime(0);
  atTime(3.2);assert.deepEqual(atTime(0).bones,saved.bones);
  actor.dispose();
});
