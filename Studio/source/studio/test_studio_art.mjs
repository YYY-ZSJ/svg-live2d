import test from 'node:test';
import assert from 'node:assert/strict';
import {documentSession} from './model.mjs';
import {modelingFixture} from './test_modeling_fixture.mjs';
import {makeDeformers} from './modeling-deformers.mjs';
import {placeSharedEdges} from './skin-shared-edge.mjs';
import {brushCommands} from './modeling-weight-brush.mjs';
import {linkedHandle} from './motion-graph.mjs';
import {sequenceChoice} from './modeling-outfits.mjs';
import {occupiedCage} from './alpha-cage.mjs';
import {checkCage} from './modeling-check.mjs';
import {unit} from './geometry.mjs';
import {buildKeyform} from './keyforms.mjs';

test('A04 · 相邻段时长、幅度不同，关键帧两侧导数一致',()=>{
  const keys=[[0,0,'linear'],[1,2,[.1,.5,.8,1.2]],[3,3],[7,5]];
  const [,left]=linkedHandle(keys,1,0),[,right]=linkedHandle(keys,1,1);
  const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8);
  near((1-left[2][3])*2/(1-left[2][2]),.5/.2);
  near(right[2][1]*2/(right[2][0]*4),-.2/.4);
});

test('S08 · 同一插槽正向循环、往返、反向一次与起始索引',()=>{
  const seq={frames:['a','b','c'],fps:10};
  const run=options=>Array.from({length:6},(_,i)=>sequenceChoice({...seq,...options},i/10)).join('');
  assert.equal(run({}),'abcabc');assert.equal(run({mode:'pingpong'}),'abcbab');
  assert.equal(run({mode:'once',reverse:true}),'cbaaaa');assert.equal(run({index:1}),'bcabca');
});

test('A06 · 透明轮廓去除空白格，关节加密保持正向和共享边',()=>{
  const grid={x:0,y:0,w:80,h:80,step:1},alpha=new Uint8Array(6400);
  for(let y=2;y<78;y++)for(let x=2;x<78;x++)if(Math.abs(x-y)<4)alpha[y*80+x]=255;
  const a=occupiedCage(grid,alpha,8),b=occupiedCage(grid,alpha,8,[[35,35]]);
  checkCage(a);checkCage(b);
  assert.ok(a.triangles.length<128&&b.triangles.length>a.triangles.length);
  assert.ok(b.vertices.some(([x,y])=>x===35&&y===35));
});

test('A06 · 三片跨网格，锁定、平滑与低权重修剪，撤销整笔',()=>{
  const m=modelingFixture(),s=documentSession(m),skin=m.rig.skins[0];
  for(const id of ['lining','trim']){
    const parent=s.index.get('character');
    s.dispatch({op:'create',id,tag:'rect',parent:parent[1].id,attrs:{width:'100',height:'20'}});
    s.dispatch({op:'skin.set',value:{...structuredClone(skin),target:id,id}});
  }
  s.dispatch({op:'skin.lock',id:'woven',bone:'upper',locked:true,vertices:[0]});
  const brush=mode=>brushCommands(m,{op:'skin.brush',id:'woven',bone:'lower',mode,weight:.4,radius:200,path:[[0,0]],falloff:'constant'},['lining','trim']);
  const before=structuredClone(m.rig.skins);
  s.dispatch(brush('smooth'));
  for(const s of m.rig.skins.filter(v=>v.mesh)){
    assert.notDeepEqual(s.vertexWeights,skin.vertexWeights);
    s.vertexWeights.forEach(row=>assert.ok(Math.abs(Object.values(row).reduce((a,b)=>a+b)-1)<1e-8));
  }
  s.dispatch(brush('prune'));assert.equal(m.rig.skins[0].vertexWeights[0].upper,1);
  s.dispatch({op:'undo'});s.dispatch({op:'undo'});assert.deepEqual(m.rig.skins,before);
});

test('L04 · 九姿态扩格不移动原网格，软笔刷只动一角',()=>{
  const m=modelingFixture(),s=documentSession(m);
  const axes=['turn','bend'].map(parameter=>({parameter,keys:[-1,0,1]}));
  const keys=axes[0].keys.flatMap(x=>axes[1].keys.map(y=>({at:[x,y],value:{offsets:[[0,0],[x,y],[0,y],[x,0]]}})));
  const d={id:'brow',kind:'warp',frame:unit,axes,keys,targets:['sleeve'],grid:{bounds:[0,0,10,10],cols:1,rows:1}};
  s.dispatch({op:'deformer.set',value:d});
  const read=()=>keys.map(({at:[turn,bend]})=>makeDeformers(m.rig).solve({turn,bend}).get('brow').project([5,5]));
  const before=read();s.dispatch({op:'deformer.grow',id:'brow',top:1,right:1});assert.deepEqual(read(),before);
  s.dispatch({op:'deformer.brush',id:'brow',at:[1,1],center:[0,-10],radius:4,delta:[1,2]});
  assert.deepEqual(read(),before);assert.deepEqual(m.rig.deformers[0].keys[8].value.offsets[0],[1,2]);
  assert.throws(()=>s.dispatch({op:'deformer.grow',id:'brow',top:100}));
});

test('L05 · 胶合强度与逐顶点权重',()=>{
  const rule={id:'neck',sourceEdge:[0,1],targetEdge:[0,1],parameter:'glue',weights:[1,.5]};
  const src=new Map([['neck',[[0,8],[10,8]]]]);
  const at=glue=>placeSharedEdges([[0,0],[10,0]],[{rule,source:'neck',neighbours:[]}],src,unit,{}, {glue});
  assert.deepEqual(at(0),[[0,0],[10,0]]);
  assert.deepEqual(at(.5),[[0,4],[10,2]]);
  assert.deepEqual(at(1),[[0,8],[10,4]]);
});
test('L03 · 弧形插值保长、循环轴跨边界',()=>{
  const f={axes:[{parameter:'p',keys:[0,1],repeat:true}],arc:[0,0],keys:[{at:[0],value:{move:[10,0]}},{at:[1],value:{move:[0,10]}}]};
  const read=buildKeyform(f);
  assert.ok(Math.abs(Math.hypot(...read({p:.5}).move)-10)<1e-9);
  assert.deepEqual(read({p:1.25}).move,read({p:.25}).move);
});
