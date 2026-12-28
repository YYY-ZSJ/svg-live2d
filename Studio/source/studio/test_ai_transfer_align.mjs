import assert from 'node:assert/strict';
import test from 'node:test';
import {prepareEdit} from './ai-task.mjs';
import {documentSession} from './model.mjs';
import {materialSamples} from './ai-weights-plan.mjs';
import {poseEvaluator,sampleAuthoredMotion} from './motion-runtime.mjs';
import {at} from './geometry.mjs';
import {topologyId} from './deform-track.mjs';
import {collar} from './example-collar.mjs';
import {splitCollar} from './examples/split-collar.mjs';
import {knot} from './examples/glue-corner.mjs';

const copy=m=>JSON.parse(JSON.stringify(m));
const reopen=m=>documentSession(copy(m));
const parts={neck:'neck',stand:'stand'};
const near=(v,n)=>assert.ok(Math.abs(v-n)<1e-9,JSON.stringify([v,n]));
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const mix=(p,q,t)=>p.map((v,i)=>v+(q[i]-v)*t);
const transfer=from=>({from,parts,forms:false,alignSeams:true});
const artwork=({rig,animation,pose,source})=>({rig,animation,pose,source});

function revision(){
  const {source,base,revised}=splitCollar(),s=reopen(base);
  const reimport={from:{source:{...base.source,svg:revised},generatedIds:[]},map:'cinnabar=stand'};
  const edit=(options,more)=>prepareEdit(s,{reimport,transfer:{...transfer(source),motion:'main',play:true,...options},...more});
  return {s,source,base:copy(base),edit};
}

test('L05 · 两边分别加密，改名换色和迁入动作时保留锁、笔迹、关键形及两套 Deform',()=>{
  const {s,source,base,edit}=revision(),old=copy(source);
  assert.throws(()=>edit({alignSeams:false}),e=>e.at==='transfer'&&e.hint.includes('alignSeams'));
  const plan=edit(),proof=plan.result.transfer;
  assert.equal(plan.result.reimport.changed,1);
  assert.deepEqual(plan.result.reimport.newIds,['clasp-glint']);
  assert.deepEqual(proof.aligned,{added:2,meshes:2,pairs:11});
  assert.equal(proof.check.unresolved,0);
  assert.equal(proof.skipped,0);
  assert.deepEqual(copy(s.model),copy(base));
  s.dispatch(plan.command);
  const next=reopen(s.model),model=next.model,{skins,sharedEdges:[edge]}=model.rig;
  assert.deepEqual(edge.sourceEdge,[27,36,28,29,30,31,32,33,37,34,35]);
  assert.deepEqual(edge.targetEdge,[0,37,1,2,3,4,5,6,36,7,8]);
  for(const field of ['sourceWeights','targetWeights','weights','minimums']){
    const previous=source.rig.sharedEdges[0][field];
    assert.deepEqual(edge[field].filter((_,i)=>i!==1&&i!==8),previous);
    near(edge[field][1],previous[0]*.55+previous[1]*.45);
    near(edge[field][8],previous[6]*.65+previous[7]*.35);
  }
  near(edge.sourceInfluence[36],.6625);near(edge.targetInfluence[36],.825);
  for(const [i,skin] of skins.entries()){
    const before=base.rig.skins[i];
    assert.deepEqual(skin.mesh.vertices.slice(0,37),before.mesh.vertices);
    assert.deepEqual(skin.weights,before.weights);
    assert.deepEqual(skin.mesh.refinements[0],before.mesh.refinements[0]);
  }
  assert.deepEqual(skins[1].weightLocks.chest,[0,1,20,37]);
  const bend=m=>m.rig.forms.find(f=>f.id==='collar-bend').keys;
  for(const [i,k] of bend(model).entries())assert.deepEqual(k.value.offsets.slice(0,37),bend(base)[i].value.offsets);
  const main=model.animation.propertyTracks.find(r=>r.id==='keep-hem');
  const clip=model.animation.clips.find(c=>c.id==='copy-main').propertyTracks.find(r=>r.id==='nod');
  assert.equal(main.topology,topologyId(skins[1]));assert.equal(clip.topology,topologyId(skins[0]));
  near(main.keys[1][1][37][1],1.925);near(clip.keys[1][1][37][1],2.275);
  assert.deepEqual(main.keys.map(([t,v,...rest])=>[t,v.slice(0,37),...rest]),base.animation.propertyTracks[0].keys);
  assert.deepEqual(clip.keys.map(([t,v,...rest])=>[t,v.slice(0,36),...rest]),source.animation.propertyTracks[0].keys);
  assert.deepEqual(model.animation.events,base.animation.events);
  assert.deepEqual(copy(source),old);
  next.dispatch({op:'undo'});assert.deepEqual(artwork(next.model),artwork(copy(base)));
  next.dispatch({op:'redo'});assert.deepEqual(artwork(next.model),artwork(copy(s.model)));
});

// Compute each desired position from the unglued take. The right end
// deliberately opens, so testing for a zero gap everywhere would be wrong.
function anchors(rows){
  return (id,index)=>{
    const {state}=rows.find(r=>r.skin.id===id),point=i=>at(state.base,state.points[i]);
    if(index<state.points.length)return point(index);
    return id==='neck'?mix(point(33),point(34),.35):mix(point(0),point(1),.45);
  };
}

test('L05 · 跳过接缝的反例可原位补缝，闭合端和活动松扣按两侧主导权逐点复核',()=>{
  const {source,edit}=revision();
  const bad=edit({alignSeams:false,allowPartial:true}),before=bad.draft.model;
  assert.equal(bad.result.transfer.skipped,1);
  const patch=prepareEdit(reopen(before),{transfer:transfer(source)});
  assert.equal(patch.result.commands,3);
  const m=patch.draft.model,edge=m.rig.sharedEdges[0];
  assert.deepEqual(copy(artwork(m)),copy(artwork(edit().draft.model)));
  const selected=new Set(Object.keys(parts)),a=materialSamples(before,selected),b=materialSamples(m,selected);
  const evaluate=poseEvaluator(m);
  let raw=0,locked=0,open=0,drift=0;
  for(let step=0;step<=240;step++){
    const time=step/60,first=anchors(a(time)),last=anchors(b(time));
    const {fasten}=evaluate(sampleAuthoredMotion(m,time),{time,animation:true});
    for(const [i,j] of edge.sourceEdge.entries()){
      const k=edge.targetEdge[i],p=first('neck',j),q=first('stand',k),u=last('neck',j),v=last('stand',k);
      const low=edge.minimums[i],amount=low+(edge.weights[i]-low)*fasten;
      const x=edge.sourceWeights[i],y=edge.targetWeights[i];
      drift=Math.max(drift,dist(u,mix(p,q,amount*y/(x+y))),dist(v,mix(q,p,amount*x/(x+y))));
      if(i<=3){raw=Math.max(raw,dist(p,q));locked=Math.max(locked,dist(u,v));}
      if(i===10)open=Math.max(open,dist(u,v));
    }
  }
  console.log(JSON.stringify({case:'collar',samples:241,raw,locked,open,drift}));
  assert.ok(raw>9&&locked<1e-9&&open>17&&drift<1e-9);
});

test('A06 · 在新增截点只刷一处主导权，重复迁入保留旧笔，冲突不得写半批',()=>{
  const {source,edit}=revision();
  const m=edit().draft.model,s=reopen(m),id='copy-lapel';
  const brush={side:'source',field:'priority',path:[[136.1,321.05]],radius:3,value:.3};
  const paint=prepareEdit(s,{weights:{seam:{id,brush},strict:true}});
  assert.equal(paint.result.weights.seam.brush.count,1);
  s.dispatch(paint.command);
  const hand=s.model.rig.sharedEdges[0],prior=copy(m.rig.sharedEdges[0]);
  prior.sourceWeights[1]=.3;
  assert.deepEqual(copy(hand),prior);
  const option={...transfer(source),prefix:'again-',motion:'main'};
  const again=prepareEdit(s,{transfer:option});
  assert.equal(again.result.transfer.keptSeams,1);
  assert.equal(again.result.transfer.aligned.added,0);
  assert.deepEqual(again.draft.model.rig.sharedEdges,[hand]);
  const frozen=copy(s.model);
  assert.throws(()=>prepareEdit(s,{transfer:{...option,rebind:true,allowPartial:true}}),e=>e.at==='transfer.alignSeams'&&/骨权重 chest/.test(e.message));
  const reversed=copy(s.model);
  reversed.rig.sharedEdges[0].sourceEdge.reverse();
  reversed.rig.sharedEdges[0].targetEdge.reverse();
  assert.throws(()=>prepareEdit(reopen(reversed),{transfer:{...option,allowPartial:true}}),/重叠接缝/);
  assert.throws(()=>prepareEdit(s,{transfer:{...option,parts:{neck:'neck'}}}),/没有完整接缝/);
  assert.throws(()=>prepareEdit(s,{transfer:option,ops:[{op:'seam.remove',id}]}),/移除了接缝/);
  assert.deepEqual(copy(s.model),frozen);
});

test('L05 · 额外同位切口保留两份独立手修与锁，不能按第一张覆盖面重采旧地址',()=>{
  const m=collar({starter:true}),mesh=m.rig.skins[0].mesh;
  mesh.vertices.push([...mesh.vertices[10]]);
  const face=mesh.triangles.find(t=>t.includes(10));
  face[face.indexOf(10)]=36;
  const s=documentSession(m);
  s.dispatch({op:'skin.lock',id:'neck',bone:'throat',vertices:[10,12],locked:true});
  s.dispatch({op:'skin.topology',id:'stand',action:'splitEdge',edge:[0,1],t:.45});
  const values=mesh.vertices.map((_,i)=>[0,i===10?.5:i===36?-.3:0]);
  s.dispatch({op:'property-set',id:'hand',value:{kind:'deform',target:'neck',channel:'offsets',keys:[[0,values],[4,values]]}});
  const updated=prepareEdit(s,{transfer:transfer(collar())}).draft.model;
  assert.deepEqual(updated.rig.skins[0].weightLocks,{throat:[10,12]});
  for(const [,points] of updated.animation.propertyTracks[0].keys)assert.deepEqual(points.slice(0,37),values);
});

test('L05 · 来源已加密，较疏新稿按旧配对补足地址，不能跨越脱离的外边',()=>{
  const source=revision().edit().draft.model,s=documentSession(collar({starter:true}));
  const plan=prepareEdit(s,{transfer:transfer(source)});
  assert.deepEqual(plan.result.transfer.aligned,{added:4,meshes:2,pairs:11});
  const after=plan.draft.model.rig.sharedEdges[0],before=source.rig.sharedEdges[0];
  for(const field of ['sourceWeights','targetWeights','weights','minimums'])assert.deepEqual(after[field],before[field]);
  const altered=copy(s.model);
  altered.rig.skins[0].mesh.vertices[27][1]-=2;
  const error=e=>e.at==='transfer.alignSeams'&&!!e.hint;
  assert.throws(()=>prepareEdit(reopen(altered),{transfer:{...transfer(source),allowPartial:true}}),error);
});

test('L05 · 镜像三片绣扣，保留一片并创建两片，任一接缝受阻都不提交半批',()=>{
  const source=knot(),m=knot({mirrored:true,scale:2}),ca=source.rig.sharedEdges[2];
  ca.sourceWeights=[1/17,.5];ca.targetWeights=[16/17,.5];
  const skin=copy(source.rig.skins[0]);
  skin.mesh.vertices=skin.mesh.vertices.map(([x,y])=>[448-2*x,2*y]);
  skin.mesh.triangles=[[0,2,1]];
  m.rig.skins=[skin];
  const s=documentSession(m);
  s.dispatch({op:'skin.topology',id:'sleeve',action:'splitEdge',edge:[0,2],t:.3});
  const original=copy(s.model),parts={sleeve:'sleeve',clasp:'clasp',wrist:'wrist'};
  const request={transfer:{from:source,mirror:true,create:true,parts,motion:'main',play:true,alignSeams:true}};
  const plan=prepareEdit(s,request);
  assert.deepEqual(plan.result.transfer.aligned,{added:1,meshes:1,pairs:7});
  assert.equal(plan.result.transfer.check.folds,0);
  const r=plan.draft.model.rig;
  near(r.sharedEdges[0].sourceWeights[1],.71);
  assert.equal(r.forms.find(f=>f.target==='clasp').keys[0].value.offsets.length,4);
  ca.weights=[.25,1];
  assert.throws(()=>prepareEdit(s,request),e=>e.at==='transfer.check'&&/copy-CA 截点 0/.test(e.message));
  assert.deepEqual(copy(s.model),original);
});
