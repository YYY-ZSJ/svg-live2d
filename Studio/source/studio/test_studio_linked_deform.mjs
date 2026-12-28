import test from 'node:test';
import assert from 'node:assert/strict';
import {documentSession} from './model.mjs';
import {regularCage} from './keyforms.mjs';
import {migrationFixture} from './test_retopology_fixture.mjs';
import {targetsFor,propertiesAt} from './property-tracks.mjs';
import {meshLinkFrame} from './modeling-mesh-links.mjs';
import {unit} from './geometry.mjs';

function setup(){
  const m=migrationFixture(),s=documentSession(m),master=m.rig.skins[0];
  s.dispatch({op:'create',id:'band',tag:'rect',attrs:{x:'-6',y:'-40',width:'214',height:'80'}});
  const link={id:'trim',source:'woven',target:'band',ownDeform:true,pinToSource:true,materialToSource:[.5,0,0,.5,0,0]};
  s.dispatch({op:'meshLink.set',value:link});
  return {m,s,link,master};
}
test('共用主件、独立修形，改权重和重划网格联动主轴与片段，整步撤销',()=>{
  const {m,s,link,master}=setup();
  const alternate=()=>targetsFor(m.rig,'deform').find(r=>r.id===link.id);
  assert.equal(alternate().mesh,m.rig.skins[0].mesh);
  const value={kind:'deform',target:'trim',channel:'offsets',keys:[[0,master.mesh.vertices.map(([x,y])=>[-x*.5,y*.125])]]};
  for(const clip of ['fold',undefined])s.dispatch({op:'property-set',id:'trim-bend',value,clip});
  s.dispatch({op:'skin.weight',id:'woven',vertex:7,bone:'lower',weight:.83});
  assert.equal(alternate().vertexWeights[7].lower,.83);
  const original=propertiesAt(m,.25).deforms;
  assert.notDeepEqual(original.trim,original.woven);
  s.dispatch({op:'skin.retopology',id:'woven',mesh:regularCage(-3,-20,107,40,8,4)});
  for(const a of [m.animation,m.animation.clips[0]]){
    const rows=a.propertyTracks.filter(r=>r.kind==='deform');
    assert.equal(rows.length,2);
    assert.equal(rows[0].topology,rows[1].topology);
    for(const r of rows)assert.equal(r.keys[0][1].length,45);
  }
  assert.equal(alternate().mesh.vertices.length,45);
  s.dispatch({op:'undo'});
  assert.deepEqual(propertiesAt(m,.25).deforms,original);
  assert.throws(()=>s.dispatch({op:'meshLink.set',value:{...link,ownDeform:false}}),/目标/);
  assert.equal(documentSession(JSON.parse(JSON.stringify(m))).model.rig.meshLinks[0].ownDeform,true);
});
test('独立修形避免与蒙皮同名，换成两倍画幅贴图仍能保持主件位置',()=>{
  const {s,link,master}=setup();
  const frame=meshLinkFrame(link,{root:unit},{skin:master,rootInverse:unit});
  assert.equal(frame.deformId,link.id);
  assert.deepEqual(frame.mesh.vertices[0],[-6,-40]);
  assert.deepEqual(frame.rootToRoot,unit);
  assert.throws(()=>s.dispatch({op:'meshLink.set',id:'trim',value:{...link,id:master.id}}),/已被蒙皮|重复|独立|一致/);
});

test('原生解除链接复制锁定权重、修形和主轴两类轨，重划独立网格不再影响主件',()=>{
  const {m,s,link}=setup();
  s.dispatch({op:'meshLink.set',value:{...link,ownDeform:false}});
  const original=structuredClone(m.rig.skins[0]);
  s.dispatch({op:'meshLink.detach',id:'trim'});
  const skin=m.rig.skins.at(-1);
  assert.equal(skin.target,'band');assert.equal(skin.id,'trim');
  assert.deepEqual(skin.weightLocks,original.weightLocks);
  assert.deepEqual(skin.vertexWeights,original.vertexWeights);
  assert.deepEqual(skin.mesh.vertices[0],[-6,-40]);
  assert.ok(m.rig.forms.some(f=>f.target==='band'));
  for(const owner of [m.animation,m.animation.clips[0]]){
    const [main,copy]=owner.propertyTracks;
    assert.equal(copy.target,'trim');
    assert.notEqual(main.id,copy.id);assert.notEqual(main.topology,copy.topology);
    assert.equal(JSON.stringify(copy.keys),JSON.stringify(main.keys));
  }
  s.dispatch({op:'skin.retopology',id:'trim',mesh:regularCage(-6,-40,214,80,8,4)});
  assert.equal(m.rig.skins.at(-1).mesh.vertices.length,45);
  assert.deepEqual(m.rig.skins[0],original);
  const reopened=documentSession(JSON.parse(JSON.stringify(m)));
  for(let i=0;i<2;i++)reopened.dispatch({op:'undo'});
  assert.equal(reopened.model.rig.meshLinks.length,1);
  assert.equal(reopened.model.rig.forms.filter(f=>f.target==='band').length,0);
  assert.equal(reopened.model.animation.clips[0].propertyTracks.length,1);
});

test('未对齐的后置仿射不能混入绑定帧，出错不更改工程',()=>{
  const {m,s,link}=setup();
  s.dispatch({op:'meshLink.set',value:{...link,pinToSource:false}});
  const state=structuredClone(m);
  assert.throws(()=>s.dispatch({op:'meshLink.detach',id:link.id}),/对齐材质/);
  assert.deepEqual(m,state);
});

test('已打变形帧的主件和从件能细分、放开、扩边和改形，原子撤回',()=>{
  const {m,s,master}=setup(),n=master.mesh.vertices.length;
  const offsets=master.mesh.vertices.map(([x,y])=>[x*.2,y*.5,{upper:[4,3],lower:[1,5]}]);
  const value={kind:'deform',target:'trim',channel:'offsets',keys:[[0,offsets]]};
  for(const clip of ['fold',undefined])s.dispatch({op:'property-set',id:'trim-bend',value,clip});
  const initial=structuredClone(m.animation),skin=()=>m.rig.skins[0];
  const edit=(action,cmd)=>s.dispatch({op:'skin.topology',action,id:master.id,...cmd});
  edit('splitFace',{triangle:2,weights:[.3,.3,.4]});
  const split=structuredClone(m.animation);
  for(const owner of [m.animation,m.animation.clips[0]]){
    const [a,b]=owner.propertyTracks.filter(r=>r.kind==='deform');
    assert.equal(a.topology,b.topology);
    assert.equal(a.keys[1][1].length,n+1);
    const v=b.keys[0][1][n];
    assert.ok(Math.abs(v[0]-skin().mesh.vertices[n][0]*.2)<1e-10);
    assert.equal(v[2].upper[0],4);
  }
  const form=m.rig.forms.find(f=>f.id==='bulge'),k=structuredClone(form.keys[0]);
  k.value.offsets[n]=[5,4];
  for(const cmd of [
    {op:'form.key',id:form.id,...k},
    {op:'skin.weight',id:master.id,vertex:n,bone:'lower',weight:.31},
    {op:'skin.topology',id:master.id,action:'release',vertex:n}
  ]){
    s.dispatch(cmd);
    assert.equal(skin().mesh.refinements.length,0);
    assert.notEqual(m.animation.propertyTracks[0].topology,split.propertyTracks[0].topology);
    s.dispatch({op:'undo'});
    assert.deepEqual(m.animation,split);
    assert.equal(skin().mesh.refinements.length,1);
  }
  edit('splitEdge',{edge:skin().mesh.triangles[0].slice(0,2)});
  edit('moveFace',{triangle:1,to:2});
  edit('extend',{bounds:[-10,-30,130,60]});
  for(const r of m.animation.clips[0].propertyTracks)assert.equal(r.keys[0][1].length,skin().mesh.vertices.length);
  for(let i=0;i<4;i++)s.dispatch({op:'undo'});
  assert.deepEqual(m.animation,initial);
  assert.deepEqual(skin(),master);
  const broken=structuredClone(master);
  broken.mesh.vertices[0][0]-=.02;
  assert.throws(()=>s.dispatch({op:'skin.set',value:broken}),/拓扑/);
  assert.deepEqual(m.animation,initial);
});

test('逐点写入从件 Deform 时只放开所选点，失败时恢复全部插值关系',()=>{
  const {m,s,master}=setup(),n=master.mesh.vertices.length;
  for(const triangle of [1,4])s.dispatch({op:'skin.topology',action:'splitFace',id:'woven',triangle});
  const values=m.rig.skins[0].mesh.vertices.map(()=>[0,0]);
  const write={op:'property-set',id:'bend',clip:'fold',vertex:n,
    value:{kind:'deform',target:'trim',channel:'offsets',keys:[[0,values]]}};
  values[n]=[6,-2];
  const before=structuredClone(m.animation),derived=()=>m.rig.skins[0].mesh.refinements.map(r=>r.vertex);
  assert.throws(()=>s.dispatch({...write,value:{...write.value,keys:[[0,[]]]}}),/顶点/);
  assert.deepEqual(m.animation,before);assert.deepEqual(derived(),[n,n+1]);
  s.dispatch(write);assert.deepEqual(derived(),[n+1]);
  const frame=structuredClone(values);frame[n+1]=[5,8];
  s.dispatch({op:'property-key',id:'bend',clip:'fold',vertex:n+1,time:.5,value:frame});
  assert.deepEqual(derived(),[]);
  assert.deepEqual(m.animation.clips[0].propertyTracks.at(-1).keys[1][1][n+1],[5,8]);
  s.dispatch({op:'undo'});s.dispatch({op:'undo'});
  assert.deepEqual(m.animation,before);assert.deepEqual(derived(),[n,n+1]);
  s.dispatch({op:'redo'});assert.deepEqual(derived(),[n+1]);
});
