import test from 'node:test';
import assert from 'node:assert/strict';
import {documentSession} from './model.mjs';
import {regularCage} from './keyforms.mjs';
import {topologyId} from './deform-track.mjs';
import {migrationFixture} from './test_retopology_fixture.mjs';
import {planRetopology} from './skin-retopology.mjs';
import {editTopology} from './skin-topology.mjs';
import {seamFixture,seamRule} from './test_modeling_seam_fixture.mjs';
import {propertiesAt} from './property-tracks.mjs';
import {transferMap} from './material-transfer.mjs';
import {brushCommands} from './modeling-weight-brush.mjs';
import {modelingFixture} from './test_modeling_fixture.mjs';

test('A06 · 斜切与非等比缩放下跨片圈锁，整片锁定时其它片仍可刷',()=>{
  const m=modelingFixture(),s=documentSession(m),skin=m.rig.skins[0];
  s.dispatch({op:'create',id:'lining',tag:'rect',parent:'character',attrs:{width:'100',height:'20',transform:'matrix(2 0 .5 .5 0 0)'}});
  s.dispatch({op:'skin.set',value:{...structuredClone(skin),target:'lining',id:'lining'}});
  const brush={id:'woven',bone:'lower',path:[[-6,0]],radius:4};
  const lock=locked=>brushCommands(m,{...brush,op:'skin.lock',locked},['lining']);
  s.dispatch(lock(true));
  assert.deepEqual(m.rig.skins[0].weightLocks.lower,[5]);
  assert.deepEqual(m.rig.skins.at(-1).weightLocks.lower,[5]);
  s.dispatch(lock(false));
  s.dispatch({op:'skin.lock',id:'woven',bone:'lower',locked:true});
  s.dispatch(brushCommands(m,{...brush,op:'skin.brush',weight:.7},['lining']));
  near(m.rig.skins.at(-1).vertexWeights[5].lower,.7);near(m.rig.skins[0].vertexWeights[5].lower,0);
  s.dispatch({op:'undo'});assert.deepEqual(m.rig.skins.at(-1).vertexWeights,skin.vertexWeights);
});

const remesh=mesh=>({op:'skin.retopology',id:'woven',mesh});
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' ≠ '+b);

test('A03 · 重建 15→45，关键形、锁点、主轴和动作内变形键保留，修改后逐步回退',()=>{
  const m=migrationFixture(),s=documentSession(m),before=structuredClone(m);
  const command=remesh(regularCage(-3,-20,107,40,8,4));
  const {report:[r]}=planRetopology(m,s.index,command);
  assert.equal(r.count,45);assert.equal(r.dropped,0);assert.equal(r.tracks.length,2);
  assert.deepEqual(r.forms,['bulge']);assert.deepEqual(m,before);
  s.dispatch(command);
  const skin=m.rig.skins[0],mesh=skin.mesh;
  assert.deepEqual(skin.weightLocks.upper,[0,9,18,27,36]);
  assert.deepEqual(skin.foldGuard.pins,[2,18]);
  const keys=m.rig.forms[0].keys[0].value.offsets;
  assert.equal(keys.length,45);assert.deepEqual(keys[4],before.rig.forms[0].keys[0].value.offsets[2]);
  for(const row of skin.vertexWeights)near(Object.values(row).reduce((a,b)=>a+b),1);
  for(const owner of [m.animation,m.animation.clips[0]]){
    const row=owner.propertyTracks[0];
    assert.equal(row.topology,topologyId(skin));assert.notEqual(row.topology,r.before);
    mesh.vertices.forEach(([x,y],i)=>{
      near(row.keys[1][1][i][0],x/4);
      near(row.keys[1][1][i][1],y/2);
    });
  }
  documentSession(JSON.parse(JSON.stringify(m)));
  near(propertiesAt(m,.5).deforms.woven[18][0],mesh.vertices[18][0]/8);
  s.dispatch({op:'property-key',id:'bend-fabric',clip:'fold',time:.5,value:keys});
  s.dispatch({op:'undo'});s.dispatch({op:'undo'});
  assert.deepEqual(m.rig,before.rig);assert.deepEqual(m.animation,before.animation);
  s.dispatch({op:'redo'});assert.deepEqual(m.rig.skins[0],skin);
});

test('A06 · 投射超限或回采误差超限整笔取消，非对齐网格保留肩线和固定点',()=>{
  const m=migrationFixture(),s=documentSession(m),before=structuredClone(m);
  const growing=remesh(regularCage(-4,-20,108,40,3,3));
  assert.throws(()=>s.dispatch(growing),/投射/);
  assert.throws(()=>s.dispatch({...growing,maxDistance:1,maxError:.01}),/误差/);
  assert.deepEqual(m,before);
  const c={...growing,maxDistance:1},r=planRetopology(m,s.index,c).report[0];
  assert.equal(r.projected,4);near(r.maxProjection,1);assert.ok(r.maxOffsetError>.01);
  s.dispatch(c);
  const skin=m.rig.skins[0];
  assert.deepEqual(skin.foldGuard.pins.map(i=>skin.mesh.vertices[i]),[[23.75,-20],[-3,0]]);
  assert.ok(skin.weightLocks.upper.length>=3);documentSession(m);
  const tri={vertices:[[0,0],[1,0],[0,1]],triangles:[[0,1,2]]};
  const edge=transferMap(tri,[[1,1]],1);
  near(edge.distance,Math.SQRT1_2);near(edge.scalars([40,1,2])[0],1.5);
});

test('L05 · 单边改变密度时自动细分邻片，保留双侧强度与邻域笔迹',()=>{
  const m=seamFixture(),s=documentSession(m),[cloth,skirt]=m.rig.skins;
  const influence=cloth.mesh.vertices.map((p,i)=>i/20);
  s.dispatch({op:'seam.set',value:{...seamRule,mode:'both',weights:[.2,1,1,1,1,1,1],sourceInfluence:influence}});
  const old=structuredClone(m.rig);
  const {skin}=editTopology(cloth,{action:'splitEdge',edge:[14,15],t:.25},m.rig.forms);
  s.dispatch({op:'skin.retopology',id:cloth.id,mesh:skin.mesh});
  const [rule]=m.rig.sharedEdges;
  assert.equal(rule.sourceEdge.length,8);assert.equal(rule.targetEdge.length,8);
  assert.equal(m.rig.skins[1].mesh.vertices.length,skirt.mesh.vertices.length+1);
  const [x,y]=m.rig.skins[1].mesh.vertices[rule.targetEdge[1]];
  near(x,-45);near(y,9);near(rule.weights[1],.4);near(rule.sourceInfluence[21],14.25/20);
  documentSession(JSON.parse(JSON.stringify(m)));
  s.dispatch({op:'undo'});assert.deepEqual(old,m.rig);
});
