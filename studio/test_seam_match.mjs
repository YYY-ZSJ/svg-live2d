import test from 'node:test';
import assert from 'node:assert/strict';
import {unit} from './geometry.mjs';
import {pairBoundary} from './seam-match.mjs';
import {documentSession} from './model.mjs';
import {topologyId} from './deform-track.mjs';
import {collar,clasp} from './example-collar.mjs';
import {seamFixture,seamRule} from './test_modeling_seam_fixture.mjs';
import {regularCage} from './keyforms.mjs';

const flat=items=>pairBoundary(...items,unit,unit);
const box=(id,x,y,w,h)=>({id,mesh:regularCage(x,y,w,h,2,2)});

test('L05 · 静止空间自动配对，穿过平移、非均匀缩放、镜像和双侧相反的三角面顺序',()=>{
  const {rig}=seamFixture();
  const result=pairBoundary(...rig.skins,[1,0,0,1,75,53],[1,0,0,1,87,47]);
  assert.deepEqual(result.sourceEdge,seamRule.sourceEdge);
  assert.deepEqual(result.targetEdge,seamRule.targetEdge);
  assert.equal(result.commands.length,0);
  const a=box('a',0,-6,20,6),b=box('b',0,0,40,8);
  const fit=pairBoundary(a,b,unit,[-.5,0,.1,1.4,20,0]);
  assert.deepEqual(fit.sourceEdge,[6,7,8]);assert.deepEqual(fit.targetEdge,[2,1,0]);
  for(const shift of [.1,10])assert.throws(()=>pairBoundary(a,b,unit,[1,0,0,1,0,shift]),/没有重合/);
  assert.throws(()=>flat([a,a]),/不同/);
});
test('L05 · 两边同时补点，保持连续形变、动作片段和手工修改，撤销一次恢复',()=>{
  const m=collar({starter:true}),s=documentSession(m);
  const basic=flat(m.rig.skins);assert.deepEqual(basic.sourceEdge,clasp.sourceEdge);
  assert.deepEqual(basic.targetEdge,clasp.targetEdge);
  for(const [id,edge,t] of [['neck',[27,28],.25],['stand',[0,1],.75]])
    s.dispatch({op:'skin.topology',id,action:'splitEdge',edge,t});
  for(const [i,skin] of m.rig.skins.entries()){
    const keys=[[.4,skin.mesh.vertices.map(([x,y])=>[x*.02,y*.01])]];
    s.dispatch({op:'property-set',id:'correct',clip:i?'listen':undefined,
      value:{kind:'deform',target:skin.id,channel:'offsets',topology:topologyId(skin),keys}});
  }
  const old=structuredClone(m),{commands,sourceEdge,targetEdge}=flat(m.rig.skins);
  assert.deepEqual(m,old);assert.equal(commands.length,2);
  assert.deepEqual(sourceEdge.slice(0,4),[27,36,37,28]);assert.deepEqual(targetEdge.slice(0,4),[0,37,36,1]);
  const value={id:'auto',mode:'both',source:'neck',target:'stand',sourceEdge,targetEdge};
  s.dispatch({op:'batch',commands:[...commands,{op:'seam.set',value}]});
  assert.equal(m.rig.forms.find(f=>f.id==='collar-bend').keys[1].value.offsets.length,38);
  const owners=[m.animation,m.animation.clips.find(c=>c.id==='listen')];
  for(const [i,skin] of m.rig.skins.entries()){
    const row=owners[i].propertyTracks.find(t=>t.id==='correct');
    assert.equal(row.topology,topologyId(skin));assert.equal(skin.mesh.refinements.length,2);
    const [x,y]=skin.mesh.vertices.at(-1),[u,v]=row.keys[0][1].at(-1);
    assert.ok(Math.hypot(x*.02-u,y*.01-v)<1e-8);assert.equal(row.keys[0][1].length,38);
  }
  s.dispatch({op:'undo'});assert.deepEqual(m.rig,old.rig);assert.deepEqual(m.animation,old.animation);
});
test('L05 · 闭环、部分重合、多个离散区间与手动指定起点',()=>{
  const a=box('a',0,0,20,12),b=box('b',0,0,20,12),ring=flat([a,b]);
  assert.equal(ring.sourceEdge.length,9);assert.equal(ring.sourceEdge.at(-1),ring.sourceEdge[0]);
  assert.deepEqual(ring.sourceEdge,ring.targetEdge);
  const c=box('c',5,12,10,8),overlap=flat([a,c]);
  assert.deepEqual(overlap.targetEdge,[0,1,2]);assert.deepEqual(overlap.sourceEdge,[9,7,10]);
  const d=box('d',0,0,20,12);
  d.mesh.vertices.forEach(([x,y],i)=>{if(y===0||y===12)d.mesh.vertices[i][1]=y===0?-1:13;});
  assert.throws(()=>flat([a,d]),/多段/);
  const right=pairBoundary(a,d,unit,unit,2);
  assert.deepEqual(right.sourceEdge,[2,5,8]);
  assert.throws(()=>pairBoundary(a,d,unit,unit,4),/所选来源点/);
});

test('L05 · 重叠网格含重复边和重复顶点时不可悄悄选中其中一层',()=>{
  const a=box('a',3,0,14,8),b=box('b',0,8,20,6);
  const {vertices,triangles}=b.mesh,offset=vertices.length;
  vertices.push(...structuredClone(vertices));triangles.push(...triangles.map(t=>t.map(v=>v+offset)));
  for(const pair of [[a,b],[b,a]])assert.throws(()=>flat(pair),/多个材料位置/);
});
