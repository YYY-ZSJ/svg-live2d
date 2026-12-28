import test from 'node:test';
import assert from 'node:assert/strict';
import {documentSession,sample} from './model.mjs';
import {modelingFixture} from './test_modeling_fixture.mjs';
import {propertiesAt} from './property-tracks.mjs';
import {makeSkeleton} from './skeleton.mjs';
import {buildKeyform} from './keyforms.mjs';

const property=(kind,target,channel,keys,clip)=>({op:'property-set',id:channel,clip,value:{kind,target,channel,keys}});
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' ≠ '+b);
const arm={parameters:{},bones:[{id:'a',x:0,y:0,length:10,angle:0},{id:'b',parent:'a',x:10,y:0,length:10,angle:0}]};
const reach=(opts={})=>makeSkeleton({...arm,constraints:[{id:'aim',type:'ik',bones:['a','b'],target:[25,0],...opts}]})({});

test('S01 · 双骨伸展、软伸直和单骨压缩保持面积',()=>{
  near(reach().ik.aim.final.tip[0],20);
  near(reach({stretch:true}).ik.aim.final.tip[0],25);
  near(reach({stretch:true,mix:.5}).ik.aim.final.tip[0],22.5);
  const soft=reach({softness:4,target:[20,0]}).ik.aim.final.tip[0];
  assert.ok(soft<20&&soft>16);
  const m=reach({bones:['a'],compress:true,preserveVolume:true,target:[0,5]}).world.get('a');
  near(m[1],.5);near(m[0]*m[3]-m[1]*m[2],1);
});
test('S01 · 六帧接管目标，不改静止设置',()=>{
  const model=modelingFixture(),ik={id:'wall',type:'ik',bones:['upper','lower'],target:[123,50],mix:0};
  model.rig.constraints=[ik];
  const s=documentSession(model);
  s.dispatch(property('constraint','wall','mix',[[0,0],[.25,1]]));
  s.dispatch(property('constraint','wall','targetY',[[0,50],[.25,110]]));
  s.dispatch(property('constraint','wall','targetX',[[0,123],[.25,85]]));
  s.dispatch(property('constraint','wall','bend',[[0,-1],[.25,1]]));
  const mid=propertiesAt(model,.125).constraints.wall;
  near(mid.mix,.5);assert.equal(mid.bend,-1);
  const result=makeSkeleton(model.rig)({},null,propertiesAt(model,.25).constraints);
  near(result.errors.wall,0);assert.deepEqual(result.ik.wall.final.target,[85,110]);
  assert.equal(ik.mix,0);
  assert.throws(()=>s.dispatch(property('constraint','wall','mix',[[0,2]])));
});
test('A04 · 骨角有过冲，参数限幅，拒绝非法时间柄',()=>{
  const s=documentSession(modelingFixture()),k=[.2,1.35,.75,1.35];
  s.dispatch(property('bone','upper','angle',[[0,0,k],[1,10]]));
  s.dispatch({op:'track',name:'smile',keys:[[0,0,k],[1,1]]});
  assert.ok(propertiesAt(s.model,.7).bones.upper.angle>10);near(sample(s.model,.7).smile,1);
  assert.throws(()=>s.dispatch(property('bone','upper','angle',[[0,0,[1.2,0,.6,1]],[1,10]])));
});
test('A03 · 片段网格位移隔离、插值、拓扑保护与重开',()=>{
  const m=modelingFixture(),s=documentSession(m),mesh=m.rig.skins[0].mesh;
  const deltas=y=>mesh.vertices.map((_,i)=>[0,i===7?y:0]);
  s.dispatch({op:'motion-clip',id:'swing',duration:1});
  s.dispatch(property('deform','woven','offsets',[[.25,deltas(0)],[.5,deltas(8)],[.75,deltas(0)]],'swing'));
  assert.equal(propertiesAt(m,.5).deforms.woven,undefined);
  s.dispatch({op:'motion-layer',id:'arm',clip:'swing',weight:.5});
  near(propertiesAt(m,.375).deforms.woven[7][1],2);
  near(propertiesAt(m,.5).deforms.woven[7][1],4);
  assert.deepEqual(propertiesAt(m,.75).deforms.woven,deltas(0));
  const saved=JSON.parse(JSON.stringify(m));documentSession(saved);
  saved.rig.skins[0].mesh.vertices.reverse();
  assert.throws(()=>documentSession(saved),/拓扑/);
  assert.throws(()=>s.dispatch({op:'property-key',clip:'swing',id:'offsets',time:.6,value:[[1,2]]}));
});
test('L01 · 非零中心、批量合角及手修保护',()=>{
  const m=modelingFixture(),axes=['turn','bend'].map(parameter=>({parameter,keys:[-1,0,1]}));
  const keys=[[0,0],[1,0],[-1,0],[0,1],[0,-1]].map(([x,y])=>({at:[x,y],value:{move:[1+10*x,2+6*y]}}));
  m.rig.forms=['ring','hand'].map(target=>({id:target,target,axes,keys}));
  const s=documentSession(m),op={op:'form.corners',ids:['ring','hand']};
  const corner=()=>buildKeyform(m.rig.forms[0])({turn:1,bend:1}).move;
  assert.deepEqual(corner(),[0,0]);s.dispatch(op);
  assert.deepEqual(corner(),[11,8]);assert.equal(m.rig.forms[1].keys.length,9);
  s.dispatch({op:'form.key',id:'ring',at:[1,1],value:{move:[8,5]}});
  s.dispatch({...op,refresh:true});assert.deepEqual(corner(),[8,5]);
  assert.throws(()=>s.dispatch({...op,ids:['ring','missing']}));
});
