import assert from 'node:assert/strict';
import test from 'node:test';
import {normalizedWeights,lockedAt,vertexWeights} from './skin-weights.mjs';
import {seamFixture} from './test_modeling_seam_fixture.mjs';
import {elbowLesson} from './example-elbow.mjs';
import {weightsHelp,queryWeights} from './ai-weights.mjs';
import {blankProject} from './project-settings.mjs';
import {regularCage} from './keyforms.mjs';
import {documentSession} from './model.mjs';
import {prepareEdit} from './ai-task.mjs';

function rotatedPanel(){
  const m=blankProject('旋转布片',264,206),mesh=regularCage(0,0,100,40,10,4);
  const ids=['left','right'];
  m.source.svg.push(['g',{id:'outer',transform:'translate(90 30) scale(1.5 1)'},
    ['rect',{id:'fabric',width:100,height:40,fill:'#2b7780'}]]);
  m.rig.bones=ids.map(id=>({id,x:90,y:30,length:20,angle:0}));
  m.rig.skins=[{id:'panel',target:'fabric',mesh,
    vertexWeights:mesh.vertices.map(([x])=>({left:100-x,right:x}))}];
  m.animation={duration:1,loop:false,tracks:{},propertyTracks:ids.map(id=>({
    id,kind:'bone',target:id,channel:'angle',keys:[[0,0],[.5,90],[1,0]]}))};
  return m;
}

const probe={id:'fabric',at:.5,pick:[75,97.5],radius:9.5,bone:'left'};
const lock={...probe,locked:true};
const stroke={id:'panel',bone:'left',at:.5,path:[[75,82.5],[75,157.5]],radius:6,falloff:'constant',weight:.9};

test('画布试刷 · 缩放父组下的 90° 旋转，四点锁住，连续笔迹改变六点，撤销重开和局部解锁',()=>{
  const s=documentSession(rotatedPanel()),before=structuredClone(s.model);
  // In this pose (x,y) maps to (90-y,30+1.5x). Neither the local
  // distance nor a circle in the untransformed source has the right scope.
  const first=queryWeights(s.model,probe);
  const second=queryWeights(s.model,{id:'panel',material:first.material,at:0});
  assert.ok(Math.hypot(second.pick[0]-157.5,second.pick[1]-45)<1e-8);
  assert.ok(Math.hypot(first.material[0]-45,first.material[1]-15)<1e-8);
  assert.deepEqual(second.weights,first.weights);assert.deepEqual(first.weights,{left:.55,right:.45});
  assert.equal(first.hits,4);assert.equal(first.bone.locked,0);
  const {command,draft,result}=prepareEdit(s,{weights:{lock,stroke,strict:true}});
  assert.deepEqual(s.model,before);
  assert.equal(result.weights.lock.vertices,4);
  assert.equal(result.weights.stroke.count,6);
  assert.deepEqual(result.weights.stroke.mean,[.3,.9]);
  const old=before.rig.skins[0],next=draft.model.rig.skins[0];
  for(const [i,[x,y]] of next.mesh.vertices.entries()){
    const [u,v]=[90-y,30+1.5*x];
    const held=Math.hypot(u-75,v-97.5)<9.5;
    const hit=Math.hypot(u-75,v-Math.min(157.5,Math.max(v,82.5)))<6;
    assert.equal(lockedAt(next,'left',i),held);
    if(hit&&!held)assert.ok(Math.abs(normalizedWeights(vertexWeights(next,i)).left-.9)<1e-12);
    else assert.deepEqual(vertexWeights(next,i),vertexWeights(old,i));
  }
  s.dispatch(command);
  const opened=documentSession(JSON.parse(JSON.stringify(s.model)));
  const after=queryWeights(opened.model,probe);
  assert.deepEqual(after.weights,first.weights);assert.deepEqual(after.locks,{left:4});
  opened.dispatch({op:'undo'});assert.deepEqual(opened.model.rig,before.rig);
  opened.dispatch({op:'redo'});assert.deepEqual(queryWeights(opened.model,probe),after);
  const release={...lock,pick:[80,90],radius:2,locked:false};
  const unlock=prepareEdit(opened,{weights:{lock:release}});
  assert.equal(unlock.result.weights.lock.vertices,1);
  assert.equal(queryWeights(unlock.draft.model,probe).bone.locked,3);
});

test('画布定位 · 隐藏祖先、换装、折叠和越界拒绝，失败时不会部分上锁',()=>{
  const m=rotatedPanel();
  m.source.svg.at(-1)[1].display='none';
  assert.throws(()=>queryWeights(m,probe),e=>e.at==='weights.at'&&e.message.includes('隐藏'));
  const atPoint={at:probe.at,pick:probe.pick};
  assert.equal(queryWeights(m,atPoint).total,0);
  delete m.source.svg.at(-1)[1].display;
  m.source.svg.push(['rect',{id:'spare',width:5,height:5}]);
  m.rig.slots=[{id:'outfit',active:'spare',choices:{shown:'fabric',spare:'spare'}}];
  const s=documentSession(m);
  assert.throws(()=>prepareEdit(s,{weights:{lock}}),/当前姿态隐藏/);
  assert.equal(queryWeights(m,atPoint).total,0);
  m.rig.slots[0].active='shown';
  assert.throws(()=>queryWeights(m,{...probe,pick:[0,0]}),e=>e.at==='weights.pick');
  assert.throws(()=>prepareEdit(s,{weights:{lock,stroke:{...stroke,id:'missing'}}}),/missing/);
  assert.equal(s.model.rig.skins[0].weightLocks,undefined);
  assert.equal(queryWeights(m,{...probe,radius:1}).hits,0);
  assert.throws(()=>prepareEdit(s,{weights:{lock:{...lock,locked:undefined}}}),/locked/);
  assert.throws(()=>prepareEdit(s,{weights:{stroke:{...stroke,pick:[75,90]}}}),/pick/);
  const values=m.rig.skins[0].mesh.vertices.map((_,i)=>i===27?[-32,0]:[0,0]);
  s.dispatch({op:'property-set',id:'collapse',value:{kind:'deform',target:'panel',channel:'offsets',keys:[[.5,values]]}});
  assert.throws(()=>queryWeights(m,probe),e=>e.at==='weights.at'&&e.hint.includes('材料'));
  assert.throws(()=>prepareEdit(s,{weights:{lock,stroke}}),/网格折叠/);
  assert.equal(queryWeights(m,atPoint).blocked,1);
  assert.equal(s.model.rig.skins[0].weightLocks,undefined);
});

test('画布查询 · 两片独立材料投影到同一 Glue 站，返回各自权重、保护和主导权',()=>{
  const s=documentSession(seamFixture()),model=prepareEdit(s,weightsHelp.examples[1]).draft.model;
  const pick=[69.33975284440275,52.04891278270918],at=.75;
  const result=id=>queryWeights(model,{id,at,pick,radius:3});
  const a=result('bodice'),b=result('skirt');
  assert.ok(Math.hypot(a.material[0],a.material[1]+4)<1e-8);
  assert.ok(Math.hypot(b.material[0]+12,b.material[1]-2)<1e-8);
  assert.deepEqual(a.weights,{top:1});assert.deepEqual(b.weights,{bottom:1});
  for(const row of [a,b]){
    assert.equal(row.pinned,1);assert.equal(row.seams[0].id,'waist');
    assert.equal(row.seams[0].station,3);
    assert.equal(row.seams[0].sourceShare,.6);assert.equal(row.seams[0].amount,1);
  }
  assert.equal(a.seams[0].other,b.id);assert.equal(b.seams[0].other,a.id);
});

test('画布试刷 · ±120° 肘弯三片同刷，保留原锁、新锁与防翻试算',()=>{
  const s=documentSession(elbowLesson());
  const where={at:1,pick:[56,48],limit:2},page=queryWeights(s.model,where);
  assert.equal(page.total,3);assert.equal(page.next,2);
  const rest=queryWeights(s.model,{...where,cursor:page.next});
  const [main,...also]=[...page.items,...rest.items].map(item=>item.id);
  assert.equal(main,'woven');assert.deepEqual(also,['lining','trim']);
  const lock={...weightsHelp.query,locked:true,also};
  const stroke={id:'sleeve',at:1,bone:'upper',path:[[82,49],[46,66]],radius:14,weight:.11,also};
  const {draft,result}=prepareEdit(s,{weights:{lock,stroke}}),summary=result.weights;
  assert.equal(summary.samples,91);assert.equal(summary.lock.vertices,18);
  assert.equal(summary.stroke.count,63);assert.ok(summary.stroke.share>0&&summary.stroke.share<1);
  assert.equal(summary.stroke.after.unresolved,0);
  for(const id of ['sleeve',...also]){
    const before=queryWeights(s.model,{...weightsHelp.query,id}),after=queryWeights(draft.model,{...weightsHelp.query,id});
    assert.equal(before.hits,6);assert.equal(after.bone.locked,6);assert.deepEqual(after.weights,before.weights);
    const skin=draft.model.rig.skins.find(s=>s.target===id);
    assert.equal(lockedAt(skin,'shade',22),true);
  }
});
