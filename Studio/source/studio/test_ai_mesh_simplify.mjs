import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {planEdits} from './ai-edit.mjs';
import {materialSamples} from './ai-weights-plan.mjs';
import {checkWeights} from './ai-weights.mjs';
import {topologyId} from './deform-track.mjs';
import {documentSession} from './model.mjs';
import {retopologySamples} from './retopology-motion.mjs';
import {paintRefinements,refinePositions} from './skin-refinement.mjs';
import {modelingFixture} from './test_modeling_fixture.mjs';
import {guarded,standby,woven} from './test_mesh_simplify_fixture.mjs';
import {flipArm} from './test_projection_scene.mjs';

const copy=value=>JSON.parse(JSON.stringify(value));
const trim=(s,id,extra={})=>planEdits(s,{mesh:{id,simplify:true,maxDrift:.1,fps:12,...extra}});
const points=(skin,ids)=>ids.map(i=>skin.mesh.vertices[i]);
function denseSleeve(){
  const read=name=>JSON.parse(readFileSync(new URL('./examples/sewn-elbow/'+name+'.json',import.meta.url)));
  const s=documentSession(read('start.svgrig'));
  for(const name of ['answer','migrate'])s.dispatch(planEdits(s,read(name)).command);
  s.dispatch(planEdits(s,{mesh:{id:'upper',grid:[4,6]}}).command);
  return s;
}

test('保形减点 · 交叉细分 265→62，保留显式锁、胶合点、固定点和从属关系，可整笔撤销',()=>{
  const s=denseSleeve(),before=copy(s.model);
  const plan=trim(s,'upper'),r=plan.preview.mesh;
  assert.deepEqual(r.rows[0].points,[265,62]);
  assert.deepEqual(r.faces,[484,84]);
  assert.equal(r.retained,12);
  assert.ok(r.motion.distance<1e-9&&r.motion.folds===0);
  assert.equal(r.motion.parts,2);
  assert.deepEqual(s.model,before);
  s.dispatch(plan.command);
  const reopened=documentSession(copy(s.model)),after=reopened.model;
  assert.equal(after.history.cursor,before.history.cursor+1);
  assert.deepEqual(after.rig.sharedEdges,before.rig.sharedEdges);
  assert.deepEqual(after.rig.skins.slice(1),before.rig.skins.slice(1));
  const old=before.rig.skins[0],skin=after.rig.skins[0];
  assert.deepEqual(points(skin,skin.weightLocks.shoulder),points(old,old.weightLocks.shoulder));
  assert.deepEqual(points(skin,skin.foldGuard.pins),points(old,old.foldGuard.pins));
  const check=checkWeights(after,{seam:{id:'joint',maxGap:.001},strict:true,fps:30});
  assert.ok(check.gap<1e-9&&check.unresolved===0);
  assert.throws(()=>trim(reopened,'upper'),/都需要保留/);
  reopened.dispatch({op:'undo'});
  assert.deepEqual(after.rig,before.rig);
  reopened.dispatch({op:'redo'});
  assert.deepEqual(after.rig,s.model.rig);
});

test('保形减点 · 不规则外轮廓、分骨绑定和关键形精确回到细分前',()=>{
  const model=modelingFixture(),skin=model.rig.skins[0];
  skin.mesh.vertices=skin.mesh.vertices.map(([x,y])=>[x+.025*y,y*(x+400)/450+2*Math.sin(x*.04)]);
  skin.bindOffsets=skin.mesh.vertices.map(([x,y])=>({upper:[x*.001,y*.02],lower:[x*-.01,y*.02]}));
  const s=documentSession(model),old=copy(model.rig);
  for(let triangle=14;triangle>=0;triangle-=2)
    s.dispatch({op:'skin.topology',id:'woven',action:'splitFace',triangle,weights:[.25,.35,.4]});
  const plan=trim(s,'woven');
  assert.deepEqual(plan.preview.mesh.rows[0].points,[23,15]);
  s.dispatch(plan.command);
  assert.deepEqual(copy(s.model.rig),old);
});

test('原生描边恢复交叉加密前的面和绘序，旧胶合点可动，新点的微小偏移也会阻止合并',()=>{
  const s=denseSleeve(),mesh=s.model.rig.skins[0].mesh;
  s.dispatch({op:'undo'});
  const before=s.model.rig.skins[0].mesh,paint=paintRefinements(mesh);
  const corners=t=>t.toSorted((a,b)=>a-b);
  assert.deepEqual(paint.faces.map(f=>corners(f.t)),before.triangles.map(corners));
  const points=copy(before.vertices),added=mesh.refinements.slice(before.refinements.length);
  points[54][0]+=.01;
  refinePositions({refinements:added},points);
  assert.ok(paint.applies(points));
  points[added[0].vertex][0]+=1e-13;
  assert.ok(!paint.applies(points));
});

test('锁住二次细分点也保留中间支点，删去无关点后一起重编号',()=>{
  const s=documentSession(modelingFixture()),id='woven',weights=[.25,.35,.4];
  for(const triangle of [15,0,0])s.dispatch({op:'skin.topology',id,action:'splitFace',triangle,weights});
  s.dispatch({op:'skin.lock',id,bone:'upper',vertices:[17],locked:true});
  const old=s.model.rig.skins[0];
  s.dispatch(trim(s,id).command);
  const after=s.model.rig.skins[0];
  assert.deepEqual(after.weightLocks.upper,[16]);
  assert.deepEqual(points(after,[15,16]),points(old,[16,17]));
  assert.deepEqual(after.mesh.refinements,[{vertex:15,from:[0,1,6],weights},{vertex:16,from:[0,1,15],weights}]);
});

function playClip(model,point){
  const s=documentSession(model);
  const vertex=model.rig.skins[0].mesh.vertices.findIndex(([x,y])=>x===point[0]&&y===point[1]);
  s.dispatch({op:'skin.topology',id:'woven',action:'release',vertex});
  s.dispatch({op:'motion-layer',id:'trial',clip:'fold',start:0,end:1});
  return materialSamples(model,new Set(['woven']));
}

test('未播放的片段也须保护，keep 保留局部三角面，复开释放后仍能播出修形',()=>{
  const s=standby(),id='woven',untouched=copy(woven().model),vertex=16;
  const before=copy(s.model),point=before.rig.skins[0].mesh.vertices[vertex];
  assert.throws(()=>trim(s,id),e=>e.at==='mesh.simplify'&&/fold.*bend-fabric.*1 秒/.test(e.message)&&/keep:\[16\]/.test(e.hint));
  assert.deepEqual(copy(s.model),before);
  const plan=trim(s,id,{keep:[vertex]});
  assert.deepEqual(plan.preview.mesh.rows[0].points,[129,28]);
  s.dispatch(plan.command);
  const after=copy(s.model),skin=after.rig.skins[0];
  for(const owner of [after.animation,after.animation.clips[0]]){
    const track=owner.propertyTracks[0];
    assert.equal(track.topology,topologyId(skin));
    assert.deepEqual(track.keys.map(k=>k[0]),[0,1]);
  }
  const compare=retopologySamples(playClip(copy(before),point),playClip(after,point));
  const signal=retopologySamples(playClip(before,point),playClip(untouched,point));
  for(let i=0;i<60;i++)assert.ok(compare(i/60)[0].peak.distance<1e-9);
  assert.ok(signal(59/60)[0].peak.distance>1.9);
});

test('减点不丢接缝邻域笔迹，输出旧顶点和新顶点的对应',()=>{
  const s=denseSleeve(),{skins,sharedEdges}=s.model.rig,vertex=101;
  const sourceInfluence=skins[0].mesh.vertices.map((_,i)=>i===vertex?0:1);
  s.dispatch({op:'seam.set',value:{...sharedEdges[0],sourceInfluence}});
  assert.throws(()=>trim(s,'upper'),/101.*接缝影响/);
  const plan=trim(s,'upper',{keep:[vertex]}),[[start,end]]=plan.preview.mesh.kept;
  assert.equal(start,vertex);
  assert.notEqual(start,end);
  const p=skins[0].mesh.vertices[start];
  s.dispatch(plan.command);
  assert.deepEqual(s.model.rig.skins[0].mesh.vertices[end],p);
  assert.equal(s.model.rig.sharedEdges[0].sourceInfluence[end],0);
});

test('提高动作限差不能丢弃骨权重、分骨偏移和关键形，keep 保留相应修笔',()=>{
  const original=woven().model,vertex=16;
  for(const [reason,edit] of [
    [/骨权重/,(_,skin)=>skin.vertexWeights[vertex]={upper:.5,lower:.5}],
    [/绑定 分骨偏移/,(_,skin)=>skin.bindOffsets=skin.mesh.vertices.map((_,i)=>i===vertex?{upper:[1,0]}:{})],
    [/bend-fabric.*分骨偏移/,m=>m.animation.clips[0].propertyTracks[0].keys[1][1][vertex].push({upper:[1,0]})],
    [/关键形/,m=>m.rig.forms[0].keys[0].value.offsets[vertex][1]+=2]
  ]){
    const model=copy(original);
    edit(model,model.rig.skins[0]);
    const s=documentSession(model),before=copy(model);
    assert.throws(()=>trim(s,'woven',{maxDrift:10}),e=>reason.test(e.message)&&/keep:\[16\]/.test(e.hint));
    assert.deepEqual(copy(model),before);
    s.dispatch(trim(s,'woven',{keep:[vertex]}).command);
    assert.equal(model.rig.skins[0].mesh.vertices.length,28);
  }
});

test('防翻约束能改变动作，局部时间通过但整段拒绝，保留局部分面后同限差通过',()=>{
  const s=guarded(),before=copy(s.model),id='woven',limits={fps:8,maxDrift:.05};
  assert.ok(trim(s,id,{...limits,to:.7}).preview.mesh.motion.distance<1e-9);
  assert.throws(()=>trim(s,id,limits),e=>e.at==='mesh.maxDrift'&&/1\.5 秒.*0\.170/.test(e.message)&&/keep:\[4\]/.test(e.hint));
  assert.deepEqual(copy(s.model),before);
  const {rows,motion}=trim(s,id,{...limits,keep:[4]}).preview.mesh;
  assert.deepEqual(rows[0].points,[6,5]);
  assert.ok(motion.distance<1e-9);
  assert.throws(()=>trim(guarded([0,1,3]),id,{...limits,maxDrift:10}),/1\.25 秒面 0 的面积不足/);
});

function projected(pitch,slope=[0,0],target='character'){
  const m=guarded().model;
  m.rig.parameters.pitch={min:-90,max:90};
  m.pose.pitch=0;
  m.animation.tracks.pitch=[[0,0],[1.5,pitch],[3,0]];
  m.rig.projection={origin:[100,60],focal:258,yaw:'turn',pitch:'pitch'};
  m.rig.surfaces=[{id:'arm',targets:[target],slope,center:[74,52],depth:50}];
  return documentSession(m);
}

test('画布偏移计入祖先透视，侧向压平拒绝写入，旁层压平和镜像姿态可核验',()=>{
  const id='woven',limits={fps:8,maxDrift:.171},safe={keep:[4]};
  assert.ok(trim(guarded(),id,limits).preview.mesh.motion.distance<limits.maxDrift);
  const tilted=projected(-21,[.15,.1]);
  assert.throws(()=>trim(tilted,id,limits),e=>e.at==='mesh.maxDrift'&&/1\.5 秒.*0\.1716/.test(e.message));
  assert.ok(trim(tilted,id,safe).preview.mesh.motion.distance<1e-9);
  const side=projected(90),before=copy(side.model);
  assert.throws(()=>trim(side,id,safe),e=>e.at==='mesh.maxDrift'&&/1\.5 秒.*投影退化/.test(e.message));
  assert.deepEqual(copy(side.model),before);
  assert.ok(trim(projected(90,[0,0],'badge'),id,safe).preview.mesh.motion.distance<1e-9);
  const mirror=documentSession(flipArm());
  mirror.dispatch({op:'skin.topology',id,action:'splitFace',triangle:0,weights:[.25,.35,.4]});
  assert.throws(()=>trim(mirror,id),/0\.75 秒.*投影退化/);
  assert.ok(trim(mirror,id,{from:.8,to:2}).preview.mesh.motion.distance<1e-9);
});

test('微小手修未在主轴上显现也不能被动作限差吞掉',()=>{
  const m=projected(-21,[.15,.1]).model;
  m.rig.forms[0].keys[0].value.offsets[4][0]+=2e-8;
  assert.throws(()=>trim(documentSession(m),'woven',{maxDrift:10}),e=>e.at==='mesh.simplify'&&/顶点 4 .*关键形/.test(e.message));
});

test('减点须明确限差，参数冲突、释放过的分面与无细分网格不猜测',()=>{
  const s=woven(),id='woven';
  for(const keep of [[-1],[16,16],[1000],null,'16'])assert.throws(()=>trim(s,id,{keep}),e=>e.at==='mesh.keep');
  for(const maxDrift of [undefined,null,-1])assert.throws(()=>trim(s,id,{maxDrift}),e=>e.at==='mesh.maxDrift');
  for(const extra of [{grid:[4,6]},{maxError:2},{preserveMotion:false}])assert.throws(()=>trim(s,id,extra),/未识别/);
  assert.throws(()=>trim(documentSession(modelingFixture()),id),/没有可收回/);
  s.dispatch({op:'skin.topology',id,action:'release',vertex:16});
  assert.throws(()=>trim(s,id),/还原/);
});
