import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {planEdits} from './ai-edit.mjs';
import {checkWeights} from './ai-weights.mjs';
import {regularCage} from './keyforms.mjs';
import {documentSession} from './model.mjs';
import {modelingFixture} from './test_modeling_fixture.mjs';

function sleeve(){
  const read=name=>JSON.parse(readFileSync(new URL('./examples/sewn-elbow/'+name+'.json',import.meta.url)));
  const s=documentSession(read('start.svgrig'));
  for(const name of ['answer','migrate'])s.dispatch(planEdits(s,read(name)).command);
  return s;
}

const upper={id:'upper',grid:[4,6]};
const preview=(s,mesh)=>planEdits(s,{mesh}).preview.mesh;

test('两条对角线只在内部相交，四角零误差，帧间极值正好移动四个画布单位',()=>{
  const m=modelingFixture(),skin=m.rig.skins[0];
  delete skin.vertexWeights;
  skin.mesh={...regularCage(0,0,10,10,1,1),triangles:[[0,1,2],[1,3,2]]};
  m.rig.forms[0].keys[0].value.offsets=[[0,0],[0,0],[0,0],[0,8]];
  const s=documentSession(m),grid={id:'woven',grid:[1,1],preserveMotion:false,maxError:0,fps:1};
  const {rows,motion}=preview(s,{...grid,maxDrift:4});
  assert.equal(rows[0].lost,0);
  assert.equal(rows[0].maxOffsetError,0);
  assert.equal(motion.time,1.5);
  assert.deepEqual(motion.material,[5,5]);
  assert.deepEqual(motion.from,[30,55]);
  assert.deepEqual(motion.to,[30,59]);
  assert.equal(motion.distance,4);
  assert.throws(()=>preview(s,{...grid,maxDrift:3.99}),e=>e.at==='mesh.maxDrift');
  assert.equal(preview(s,{...grid,preserveMotion:true,maxDrift:0}).motion.distance,0);
});

test('A06 · 回采偏移和权重误差均为零时，换分格仍可改变袖口动作',()=>{
  const s=sleeve(),before=structuredClone(s.model);
  const grid={...upper,preserveMotion:false,maxError:.01};
  const old=preview(s,grid);
  assert.equal(old.motion,undefined);
  assert.deepEqual(old.rows[0].points,[58,43]);
  assert.equal(old.rows[0].maxOffsetError,0);
  assert.equal(old.rows[0].maxWeightError,0);
  const {motion}=preview(s,{...grid,fps:5});
  assert.equal(motion.parts,2);
  assert.equal(motion.folds,0);
  assert.equal(motion.id,'upper');
  assert.equal(motion.time,.9);
  assert.ok(motion.distance>4.5);
  assert.ok(Math.abs(Math.hypot(...motion.from.map((n,i)=>n-motion.to[i]))-motion.distance)<.0001);
  assert.throws(()=>planEdits(s,{paint:[{ids:['upper-ink'],attrs:{fill:'#122'}}],
    mesh:{...grid,fps:5,maxDrift:.1}}),e=>e.at==='mesh.maxDrift'&&/upper.*0\.9.*材料点/.test(e.message)&&/画布/.test(e.hint));
  assert.deepEqual(s.model,before);
});

test('A06 · 保形加密通过局部动作限差，复开双向胶合并整笔撤销重做',()=>{
  const s=sleeve(),before=structuredClone(s.model.rig);
  const {command,preview}=planEdits(s,{mesh:{...upper,from:.8,to:1.1,fps:60,maxDrift:.01}});
  assert.ok(preview.mesh.motion.distance<1e-9);
  assert.ok(preview.mesh.motion.samples>=19);
  s.dispatch(command);
  const reopened=documentSession(JSON.parse(JSON.stringify(s.model)));
  assert.equal(reopened.model.rig.sharedEdges[0].mode,'both');
  assert.deepEqual(reopened.model.rig.skins[1],before.skins[1]);
  const check=checkWeights(reopened.model,{seam:{id:'joint',maxGap:.001},strict:true,fps:60});
  assert.ok(check.gap<1e-9);
  assert.equal(check.unresolved,0);
  reopened.dispatch({op:'undo'});
  assert.deepEqual(reopened.model.rig,before);
  reopened.dispatch({op:'redo'});
  assert.deepEqual(reopened.model.rig,s.model.rig);
});

test('动作限差按画布单位测量，参数异常和采样超限可定位',()=>{
  const m=modelingFixture(),mesh={id:'woven',grid:[2,2],preserveMotion:false,fps:4};
  delete m.rig.skins[0].vertexWeights;
  const distance=preview(documentSession(structuredClone(m)),mesh).motion.distance;
  m.source.svg.find(r=>r[1]?.id==='character')[1].transform='translate(25 50) scale(-2 2)';
  const s=documentSession(m),scaled=preview(s,mesh).motion.distance;
  assert.ok(Math.abs(scaled-2*distance)<.00001);
  for(const maxDrift of [-1,'1',null,Infinity])
    assert.throws(()=>preview(s,{...mesh,maxDrift}),e=>e.at==='mesh.maxDrift');
  assert.throws(()=>preview(s,{...mesh,fps:240}),e=>e.at==='mesh'&&/513/.test(e.message));
  assert.throws(()=>preview(s,{...mesh,from:1,to:1}),/from、to/);
});

test('外层有非线性蒙皮时，隔着中间组也不把内层偏差当成画布距离',()=>{
  const m=modelingFixture(),[inner]=m.rig.skins,outer=structuredClone(inner);
  delete inner.vertexWeights;
  const character=m.source.svg.find(r=>r[1]?.id==='character');
  const i=character.findIndex(r=>r[1]?.id==='sleeve');
  character[i]=['g',{id:'lining'},character[i]];
  m.rig.skins=[inner,{...outer,id:'coat',target:'character'},
    {id:'lining',target:'lining',mesh:structuredClone(inner.mesh)}];
  const s=documentSession(m),spec={id:'woven',grid:[2,2],preserveMotion:false,fps:4};
  const {motion}=preview(s,spec);
  assert.equal(motion.distance,undefined);
  assert.match(motion.incomplete.cause,/character/);
  assert.throws(()=>preview(s,{...spec,maxDrift:100}),e=>e.at==='mesh.maxDrift'&&/非线性/.test(e.message));
});
