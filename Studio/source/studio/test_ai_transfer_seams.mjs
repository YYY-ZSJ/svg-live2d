import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {planEdits} from './ai-edit.mjs';
import {transferSpec} from './ai-transfer-map.mjs';
import {transferSource} from './ai-transfer-source.mjs';
import {materialSamples} from './ai-weights-plan.mjs';
import {collar} from './example-collar.mjs';
import {parts,sleeveArt} from './examples/transfer-seams/prepare.mjs';
import {at} from './geometry.mjs';
import {documentSession} from './model.mjs';
import {blankProject} from './project-settings.mjs';

const copy=x=>JSON.parse(JSON.stringify(x));
function sleeve(){
  const read=name=>JSON.parse(readFileSync(new URL('./examples/sewn-elbow/'+name+'.json',import.meta.url)));
  const s=documentSession(read('start.svgrig'));
  for(const name of ['answer','migrate'])s.dispatch(planEdits(s,read(name)).command);
  const brush={side:'source',field:'influence',path:[[78,-13],[106,-13]],radius:16,value:.68,pressures:[.25,.9]};
  s.dispatch(planEdits(s,{weights:{seam:{id:'joint',brush},strict:true,fps:8}}).command);
  return s.model;
}
const source=sleeve(),request={parts,create:true,motion:'main'};
const library=transferSource(source,transferSpec(request)).template;
function target(options={}){
  const svg=sleeveArt(source,options),view=svg[1].viewBox.split(' ').map(Number);
  const m=blankProject('新袖',view[2],view[3]);
  m.source.svg=svg;
  return documentSession(m);
}
function take(s,from=library,extra={}){
  return planEdits(s,{transfer:{from,parts,create:true,play:true,check:{fps:10},...extra}});
}

function assertMotion(src,dest,ids,times,project=p=>p){
  const a=materialSamples(src,new Set(Object.keys(ids)));
  const b=materialSamples(dest,new Set(Object.values(ids)));
  for(const t of times){
    const old=a(t),now=b(t);
    for(const {skin,state} of old){
      const out=now.find(s=>s.skin.id===ids[skin.id]).state;
      for(const [j,p] of state.points.entries()){
        const [x,y]=project(at(state.base,p)),[u,v]=at(out.base,out.points[j]);
        assert.ok(Math.hypot(x-u,y-v)<1e-9,skin.id+' '+j+' @ '+t);
      }
    }
  }
}

test('双袖工程和可复用库 · 缩放或镜像保留锁、双向胶合、弧弯和笔迹，复开可整笔撤销',()=>{
  const frozen=copy(library);
  assert.equal(library.source,undefined);
  for(const [from,options] of [[source,{}],[library,{mirror:true}],[library,{outer:true}]]){
    const s=target(options),before=copy(s.model);
    const p=take(s,from,{...from===source&&{motion:'main'},mirror:!!options.mirror});
    assert.equal(p.preview.transfer.seams,1);
    s.dispatch(p.command);
    const reopened=documentSession(copy(s.model)),m=reopened.model,{skins,sharedEdges:[e]}=m.rig;
    assert.deepEqual([e.id,e.source,e.target,e.mode],['copy-joint','copy-upper','copy-fore','both']);
    assert.deepEqual(e.sourceInfluence,source.rig.sharedEdges[0].sourceInfluence);
    assert.equal(e.radius,70);
    assert.equal(e.sourceRadius??e.radius,options.outer?56:70);
    for(const [i,s] of skins.entries()){
      assert.equal(s.foldGuard.joint.span,100);
      const locks=Object.entries(source.rig.skins[i].weightLocks??{});
      assert.deepEqual(s.weightLocks??{},Object.fromEntries(locks.map(([id,v])=>['copy-'+id,v])));
      assert.deepEqual(s.mesh.refinements,source.rig.skins[i].mesh.refinements);
    }
    const center=source.view[0]+source.view[2]/2;
    assertMotion(source,m,{upper:'copy-upper',fore:'copy-fore'},Array.from({length:33},(_,i)=>i/8),
      ([x,y])=>[1.25*(options.mirror?2*center-x:x),1.25*y]);
    reopened.dispatch({op:'undo'});
    assert.deepEqual(m.rig,before.rig);
    reopened.dispatch({op:'redo'});
    assert.deepEqual(m.rig,s.model.rig);
  }
  assert.deepEqual(copy(library),frozen);
});

test('仅取单侧时省略跨界接缝，非等比半径拒写，显式接受局部结果仍列出风险',()=>{
  const one={parts:{upper:'crest'},create:true};
  const {template,omitted}=transferSource(source,transferSpec(one));
  assert.equal(omitted,1);
  assert.equal(template.sharedEdges,undefined);
  const s=target(),pick=take(s,source,{...one,play:false});
  assert.equal(pick.preview.transfer.omitted,1);
  assert.equal(pick.preview.transfer.seams,undefined);
  s.dispatch(pick.command);
  assert.equal(s.model.rig.skins.length,1);
  assert.equal(s.model.rig.sharedEdges,undefined);
  const legacy=copy(library);
  delete legacy.sharedEdges;
  for(const from of [template,legacy]){
    const dest=target();
    dest.dispatch(take(dest,from,{parts:from===template?one.parts:parts,play:false}).command);
    assert.equal(dest.model.rig.skins.length,from.selectedSkins.length);
    assert.equal(dest.model.rig.sharedEdges,undefined);
  }
  const wide=target({height:1.125}),before=copy(wide.model);
  assert.throws(()=>take(wide),e=>e.at==='transfer'&&/接缝 joint.*横纵缩放不同/.test(e.message));
  assert.deepEqual(copy(wide.model),before);
  const partial=take(wide,library,{allowPartial:true});
  assert.equal(partial.preview.transfer.skipped,1);
  assert.match(partial.preview.transfer.first[0],/胶合半径/);
  assert.ok(!partial.command.commands.some(c=>c.op==='seam.set'));
});

test('再次迁入动作沿用已有手修，重绑冲突和反向重复接缝不覆盖原稿',()=>{
  const s=target();
  s.dispatch(take(s).command);
  const value=copy(s.model.rig.sharedEdges[0]);
  value.sourceInfluence[3]=.12;
  s.dispatch({op:'seam.set',value});
  const again={bones:{shoulder:'copy-shoulder',elbow:'copy-elbow'},prefix:'again-',play:false};
  const p=take(s,library,again);
  assert.equal(p.preview.transfer.keptSeams,1);
  assert.equal(p.preview.transfer.seams,undefined);
  s.dispatch(p.command);
  assert.deepEqual(s.model.rig.sharedEdges,[value]);
  const replay=opts=>take(s,library,{...again,prefix:'third-',...opts});
  assert.throws(()=>replay({rebind:true}),/重叠接缝/);
  const reverse={...value,sourceEdge:value.sourceEdge.toReversed(),targetEdge:value.targetEdge.toReversed()};
  s.dispatch({op:'seam.set',value:reverse});
  const before=copy(s.model);
  assert.throws(()=>replay(),/重叠接缝/);
  assert.deepEqual(copy(s.model),before);
});

function fastener(){
  const m=collar();
  m.rig.parameterDrivers=[];
  m.animation.tracks.fasten=[[0,1],[1,.45],[3,.9],[4,1]];
  const seam=m.rig.sharedEdges[0];
  seam.sourceInfluence=m.rig.skins[0].mesh.vertices.map((_,i)=>i===10?.25:1);
  return m;
}
function claspPlan(s,from,extra={}){
  const transfer={parts:{neck:'neck',stand:'stand'},forms:false,motion:'main',play:true,check:{fps:8}};
  return planEdits(s,{transfer:{...transfer,from,...extra}});
}

test('旧领口换到重编号材料，按位置找截点和笔迹，迁移松扣曲线及两侧优先权',()=>{
  const src=fastener(),m=collar({starter:true}),mesh=m.rig.skins[0].mesh;
  m.rig.parameters.zip={min:0,max:1,default:1};m.pose.zip=1;
  const flip=i=>mesh.vertices.length-1-i;
  mesh.vertices.reverse();
  mesh.triangles=mesh.triangles.map(t=>t.map(flip));
  const s=documentSession(m);
  s.dispatch(claspPlan(s,src,{parameters:{fasten:'zip'}}).command);
  const before=src.rig.sharedEdges[0],after=s.model.rig.sharedEdges[0];
  assert.equal(after.parameter,'zip');
  assert.deepEqual(after.sourceEdge,before.sourceEdge.map(flip));
  assert.deepEqual(after.sourceInfluence,before.sourceInfluence.toReversed());
  for(const field of ['minimums','sourceWeights','targetWeights','sourceRadius','radius'])assert.deepEqual(after[field],before[field]);
  assert.deepEqual(s.model.animation.clips.find(c=>c.id==='copy-main').tracks.zip,src.animation.tracks.fasten);
});

test('立领内侧加密后，沿旧面插值笔迹，松扣时两端仍和原动作对齐',()=>{
  const src=fastener(),m=collar({starter:true});
  m.rig.parameterDrivers=[];
  const s=documentSession(m);
  s.dispatch({op:'skin.topology',id:'neck',action:'splitEdge',edge:[0,10],t:.5});
  s.dispatch(claspPlan(s,src).command);
  const e=s.model.rig.sharedEdges[0];
  assert.ok(Math.abs(e.sourceInfluence.at(-1)-.625)<1e-12);
  assertMotion(src,s.model,{neck:'neck',stand:'stand'},[0,.6,1,2.4,3,4]);
});

test('切换对角线会丢邻域涂权，缺少共同截点或贴合参数范围改变时也拒绝整批',()=>{
  const src=fastener(),m=collar({starter:true}),mesh=m.rig.skins[0].mesh;
  mesh.triangles.splice(0,2,[0,1,9],[1,10,9]);
  assert.throws(()=>claspPlan(documentSession(m),src),/接缝影响笔迹/);
  const s=documentSession(collar({starter:true}));
  s.dispatch({op:'skin.topology',id:'neck',action:'splitEdge',edge:[27,28],t:.5});
  assert.throws(()=>claspPlan(s,src),/相邻的外边/);
  const bad=collar({starter:true});
  bad.rig.parameters.zip={min:-1,max:1,default:1};bad.pose.zip=1;
  assert.throws(()=>claspPlan(documentSession(bad),src,{parameters:{fasten:'zip'}}),/贴合参数.*范围/);
});
