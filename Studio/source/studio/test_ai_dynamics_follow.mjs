import assert from 'node:assert/strict';
import test from 'node:test';
import {documentSession} from './model.mjs';
import {prepareEdit} from './ai-task.mjs';
import {createInstance,loadModel} from './web-runtime.mjs';
import {at,mul,invert} from './geometry.mjs';
import {neighbor64} from './bake-grid.mjs';
import {latch,cases,capture} from './test_ai_dynamics_follow_fixture.mjs';
import {tassel} from './examples/bridged-tassel.mjs';
import {inheritanceModes} from './skeleton-transform.mjs';

const run=m=>createInstance(loadModel(JSON.parse(JSON.stringify(m))),{physicsClock:'timeline'});
const times=Array.from({length:961},(_,i)=>i/960);
for(const t of [.49,.5003,.5007,.95,.52505,.5252,.52530])
  times.push(t,neighbor64(t,-1),neighbor64(t,1));
for(let i=0;i<=120;i++)times.push(.4999+i/100000);
for(let i=0;i<=100;i++)times.push(.525+i/200000);

// Independent SDK replay of both axes. Include both floating-point neighbors
// of layer and slot cuts, and a return to earlier times after the main pass.
function audit(source,target,times,window=[.49,.95],prior=source){
  const players=[source,target,prior].map(m=>run(m));
  let peak=0,outside=0,tip=0,worst,visible=0;
  try{
    for(const t of times){
      const inside=t>=window[0]&&(t<window[1]||prior!==source&&t===window[1]);
      const a=players[inside?0:2].seek(t).modeling,b=players[1].seek(t).modeling;
      assert.deepEqual(b.bonePhysics,a.bonePhysics);
      assert.deepEqual(b.slots,a.slots);
      for(const bone of source.rig.bones){
        const {id,length}=bone;
        if(!a.activeBones.includes(id))continue;
        if(!['fold','end','tail','tag'].includes(id))assert.deepEqual(a.bones[id],b.bones[id]);
        for(const key of a.solvedBones?['solvedBones','bones']:['bones']){
          const u=a[key][id],v=b[key][id];
          for(const p of [[0,0],[length,0],[0,length]]){
            const [x,y]=at(u,p),[i,j]=at(v,p),d=Math.hypot(x-i,y-j);
            if(!inside)outside=Math.max(outside,d);
            else if(d>peak){peak=d;worst={t,id};}
            if(p[0]&&id==='end')tip=Math.max(tip,d);
            if(p[0]&&id==='tail'&&a.slots.trim==='long')visible=Math.max(visible,d);
          }
        }
      }
    }
  }finally{for(const p of players)p.dispose();}
  return {samples:times.length,peak,worst,tip,outside,visible};
}

for(const space of ['local','world']){
  test('A08 · '+space+' 跨过实时反折节烘焙长穗，局部刷新后倒序检查两端与物理状态',()=>{
    const source=tassel(),s=documentSession(source),bones=['fold','tag'];
    const request={...capture(space),bones};
    const initial=prepareEdit(s,{dynamics:request});
    assert.equal(initial.result.dynamics.bake.followers.count,1);
    const editable=documentSession(JSON.parse(JSON.stringify(initial.draft.model)));
    const clip=editable.model.animation.clips.at(-1);
    assert.deepEqual(clip.propertyTracks.map(r=>r.target),bones);
    const initialKeys=clip.propertyTracks.map(r=>r.keys.length);
    const replay=audit(source,editable.model,times);
    assert.ok(replay.peak<=.04&&replay.outside<1e-8,JSON.stringify(replay));

    const row=clip.propertyTracks[1],keys=structuredClone(row.keys);
    const key=keys.find(k=>k[0]>.05&&k[0]<.29);
    key[1][space==='local'?1:5]+=8;
    editable.dispatch({op:'property-set',clip:clip.id,id:row.id,value:{keys}});
    const prior=structuredClone(editable.model),from=.51,to=.82;
    const bake={id:clip.id,from,to,refresh:true,tolerance:.04};
    const fixed=prepareEdit(editable,{dynamics:{bones,bake}});
    assert.ok(fixed.result.dynamics.bake.refresh.beforeError>5);
    editable.dispatch(fixed.command);
    const saved=documentSession(JSON.parse(JSON.stringify(editable.model)));
    assert.deepEqual(saved.model.rig,source.rig);
    assert.deepEqual(saved.model.animation.events,source.animation.events);
    const edges=[from,to].flatMap(t=>[neighbor64(t,-1),t,neighbor64(t,1)]);
    const reverse=audit(source,saved.model,[...times,...edges].reverse(),[from,to],prior);
    assert.ok(reverse.peak<=.04&&reverse.outside<1e-8,JSON.stringify(reverse));
    saved.dispatch({op:'undo'});assert.deepEqual(saved.model.animation,prior.animation);
    saved.dispatch({op:'redo'});assert.deepEqual(saved.model.animation,editable.model.animation);
    console.log(JSON.stringify({space,initialKeys,refreshedKeys:clip.propertyTracks.map(r=>r.keys.length),replay,reverse}));
  });

  test('S06 · '+space+' 只冻结折节，核对原生手柄、路径与 IK 两种次序和中途换装',()=>{
    for(const [name,model,count,tolerance=.04] of cases()){
      const source=structuredClone(model),s=documentSession(model);
      const {draft,result}=prepareEdit(s,{dynamics:capture(space,tolerance)});
      assert.deepEqual(s.model,source);
      const b=result.dynamics.bake,target=draft.model;
      assert.deepEqual(target.rig,model.rig);
      assert.deepEqual(target.animation.clips.at(-1).propertyTracks.map(r=>r.target),['fold']);
      assert.equal(b.followers.count,count);
      assert.ok(b.followers.maxError<=b.maxError&&b.maxError<=tolerance);
      const replay=audit(model,target,times);
      assert.ok(replay.peak<tolerance&&replay.outside<1e-8,JSON.stringify(replay));
      if(name==='latch'&&space==='local'){
        assert.ok(b.refinement.initialError>.045);
        assert.equal(b.refinement.initialWorst.bone,'end');
        assert.ok(b.keys<25);
      }
      if(name==='extended')assert.ok(b.keys<30);
      if(name==='costume'){
        assert.ok(replay.visible>0&&replay.visible<.04);
        assert.equal(b.refinement.initialWorst.bone,'tail');
        assert.equal(b.refinement.initialWorst.time,.5252);
        assert.ok(b.refinement.initialError>.06);
      }
      if(name==='off')assert.equal(replay.visible,0);
      console.log(JSON.stringify({name,space,keys:b.keys,proof:b.maxError,follows:b.followers.count,
        first:b.refinement?.initialError,...replay}));
    }
  });

  test('S06 · '+space+' 只给上节试力，硬切的子骨摆动仍来自原层',()=>{
    const m=latch(),s=documentSession(m),forces={bones:'fold',forceX:-1100};
    const forced=prepareEdit(s,{dynamics:forces}).draft.model;
    const bake={id:'gust',space,isolate:true,bridgeFrames:0,tolerance:.08,from:.49,to:.76};
    const {draft,result}=prepareEdit(s,{dynamics:{...forces,bake}});
    assert.deepEqual(draft.model.rig,m.rig);
    const [base,wind,output]=[m,forced,draft.model].map(run);
    let peak=0,outside=0;
    try{
      for(const t of times){
        const a=base.seek(t).modeling,b=output.seek(t).modeling;
        assert.deepEqual(a.bonePhysics,b.bonePhysics);
        const active=t>=.49&&t<.76;
        const fold=active?wind.seek(t).modeling.bones.fold:a.bones.fold;
        // Only the recorded handle receives trial forces. The child's spring
        // remains live, inheriting the handle's motion through its normal parent.
        const end=mul(fold,mul(invert(a.bones.fold),a.bones.end));
        for(const p of [[0,0],[31,0],[0,31]]){
          const [x,y]=at(end,p),[u,v]=at(b.bones.end,p),d=Math.hypot(x-u,y-v);
          if(active)peak=Math.max(peak,d);else outside=Math.max(outside,d);
        }
      }
    }finally{for(const a of [base,wind,output])a.dispose();}
    const info=result.dynamics.bake;
    assert.ok(info.refresh.trial.error+info.maxError<=bake.tolerance);
    assert.ok(peak<bake.tolerance&&outside<1e-8);
    console.log(JSON.stringify({space,peak,outside,trial:info.refresh.trial.error,stored:info.maxError}));
  });
}

test('S06 · 反折节切换继承方式后仍按实际物理逐轴回读，不改选区外姿态',()=>{
  const checks=[...times].reverse(),dynamics={...capture(),bones:['fold','tag']};
  for(const inherit of inheritanceModes){
    const source=tassel();
    source.rig.bones.find(b=>b.id==='end').inherit=inherit;
    const {draft,result}=prepareEdit(documentSession(source),{dynamics});
    const {peak,outside}=audit(source,draft.model,checks);
    assert.ok(peak<=.04&&outside<1e-8,JSON.stringify({inherit,peak,outside}));
    console.log(JSON.stringify({inherit,checks:checks.length,keys:result.dynamics.bake.keys,peak,outside}));
  }
});

test('A08 · 重开后只重烘手改的时间窗，峰值定位长末端，撤销与重做完整',()=>{
  const m=latch(),s=documentSession(m),initial=prepareEdit(s,{dynamics:capture()});
  const editable=documentSession(JSON.parse(JSON.stringify(initial.draft.model)));
  const row=editable.model.animation.clips.at(-1).propertyTracks[0],keys=structuredClone(row.keys);
  keys.find(k=>k[0]>.13)[1][2]+=12;
  editable.dispatch({op:'property-set',clip:'catch',id:row.id,value:{keys}});
  const prior=structuredClone(editable.model);
  const request={dynamics:{bones:'fold',bake:{id:'catch',refresh:true,from:.57,to:.82,tolerance:.04}}};
  const fixed=prepareEdit(editable,request);
  editable.dispatch(fixed.command);
  const saved=documentSession(JSON.parse(JSON.stringify(editable.model)));
  const edges=[.57,.82].flatMap(t=>[neighbor64(t,-1),t,neighbor64(t,1)]);
  const stats=audit(m,saved.model,[...times,...edges],[.57,.82],prior);
  assert.ok(stats.outside<1e-8&&stats.peak<.04);
  const info=fixed.result.dynamics.bake;
  assert.equal(info.refresh.beforeWorst.bone,'end');
  assert.ok(info.refresh.beforeError>10);
  saved.dispatch({op:'undo'});
  assert.deepEqual(saved.model.animation,prior.animation);
  saved.dispatch({op:'redo'});
  assert.deepEqual(saved.model.animation,editable.model.animation);
  console.log(JSON.stringify({stats,report:info}));
});
