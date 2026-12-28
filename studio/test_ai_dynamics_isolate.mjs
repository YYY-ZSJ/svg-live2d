import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {documentSession} from './model.mjs';
import {prepareEdit} from './ai-task.mjs';
import {createInstance,loadModel} from './web-runtime.mjs';
import {at,invert,mul} from './geometry.mjs';
import {sampleFinal} from './final-pose.mjs';
import {neighbor64} from './bake-grid.mjs';

const fixture=()=>JSON.parse(readFileSync(new URL('./examples/ai-latch.svgrig.json',import.meta.url)));
const json=x=>JSON.parse(JSON.stringify(x)),run=(m,clock='timeline')=>createInstance(loadModel(m),{physicsClock:clock});
const chain={bones:'end',count:2,id:'drag',space:'parent',forceX:-1450};
const take={id:'gust',from:.49,to:.72,isolate:true,tolerance:.08};
const edit=(model,bake,settings=chain)=>prepareEdit(documentSession(model),{dynamics:{...settings,bake}});

// This chain inherits both parent axes. Form an independent crossfade
// directly from the two live poses at the same master time, without using
// the intermediate clip, fitted keys or the bake verifier.
function reference(original,forced,weight,space){
  const out={root:original.root};
  const mix=(a,b)=>sampleFinal([[0,a,'linear'],[1,b]],'world',weight);
  for(const [id,parent] of [['fold','root'],['end','fold']]){
    const local=mul(invert(original[parent]),original[id]);
    out[id]=space==='local'?mul(out[parent],mix(local,mul(invert(forced[parent]),forced[id]))):
      mix(mul(out[parent],local),forced[id]);
  }
  return out;
}
function deviation(model,a,b){
  let peak=0;
  for(const {id,length} of model.rig.bones){
    for(const p of [[0,0],[length,0],[0,length]]){
      const [x,y]=at(a[id],p),[u,v]=at(b[id],p);
      peak=Math.max(peak,Math.hypot(x-u,y-v));
    }
  }
  return peak;
}
function review(source,forced,result,space,{from,to}){
  const times=new Set([.75,.5005,0,.5,1,.50029,.501]);
  for(let i=0;i<=480;i++)times.add(i/480);
  for(let i=0;i<=240;i++)times.add(.4999+i/200000);
  for(const t of [from,to,from+1/30,to-1/30,.5003,.5007])
    for(const v of [t,neighbor64(t,-1),neighbor64(t,1)])times.add(v);
  const actors=[source,forced,result].map(m=>run(m));
  let peak=0,outside=0,jump=0,hit=0,exterior=0,worst;
  try{
    for(const t of times){
      const [base,wind,actual]=actors.map(a=>a.seek(t).modeling);
      assert.deepEqual(actual.bonePhysics,base.bonePhysics);
      assert.deepEqual(actual.bones.root,base.bones.root);
      assert.deepEqual(actual.sliders,base.sliders);
      const d=deviation(source,base.bones,actual.bones);
      if(t<from||t>=to){exterior++;outside=Math.max(outside,d);}
      if([from,neighbor64(from,1),neighbor64(to,-1),to].includes(t))jump=Math.max(jump,d);
      if(t===.5005)hit=d;
      const w=Math.max(0,Math.min(1,30*(t-from),30*(to-t)));
      const expected=w===0?base.bones:reference(base.bones,wind.bones,w,space);
      const e=deviation(source,expected,actual.bones);
      if(e>peak){peak=e;worst=t;}
    }
  }finally{actors.forEach(a=>a.dispose());}
  return {samples:times.size,exterior,outside,peak,worst,jump,hit};
}

for(const space of ['world','local'])test('临时试力 '+space+' · 开合短峰在桥接帧内，原外力、前后动作、重开和实时物理不变',t=>{
  const m=fixture(),original=structuredClone(m),forced=edit(m,undefined).draft.model;
  const {result,draft,command,times}=edit(m,{...take,space});
  assert.deepEqual(m,original);
  assert.deepEqual(command.commands.map(c=>c.op),['motion-clip','motion-layer']);
  const {bake,trialConstraints,constraints}=result.dynamics;
  assert.equal(trialConstraints,2);assert.equal(constraints,0);
  assert.equal(bake.refresh.isolated,true);
  assert.ok(bake.refresh.outsideChecks>=4&&bake.refresh.outsideError===0);
  assert.ok(bake.refresh.trial.error+bake.maxError<=take.tolerance);
  assert.ok(times.includes(take.from)&&times.includes(take.to)&&times.includes(bake.refresh.beforeWorst.time));
  const saved=documentSession(json(draft.model));
  assert.deepEqual(saved.model.rig,m.rig);
  assert.deepEqual(saved.model.animation.events,m.animation.events);
  const clips=saved.model.animation.clips;
  assert.deepEqual(clips.map(c=>c.id),['flip','gust']);
  assert.ok(clips.at(-1).propertyTracks.every(r=>r.kind==='final'&&r.channel===space));
  const stats=review(m,forced,saved.model,space,take);
  t.diagnostic(JSON.stringify({space,...stats}));
  assert.equal(stats.outside,0);
  assert.ok(stats.jump<1e-8&&stats.peak<=take.tolerance&&stats.hit>.2&&stats.hit<6);
  const live=[run(m,'live'),run(saved.model,'live')];
  try{
    for(let i=0;i<=240;i++){
      const time=i/240,[a,b]=live.map(p=>p.update(time-p.elapsed).modeling);
      assert.deepEqual(a.bonePhysics,b.bonePhysics);
      if(time<take.from||time>=take.to)assert.deepEqual(a.bones,b.bones);
    }
  }finally{live.forEach(p=>p.dispose());}
  saved.dispatch({op:'undo'});
  assert.deepEqual(saved.model.animation,m.animation);
  saved.dispatch({op:'redo'});
  assert.deepEqual(saved.model.animation,json(draft.model.animation));
});

function delta(a,b,times){
  const [left,right]=[run(a),run(b)];
  try{return times.map(t=>deviation(a,left.seek(t).modeling.bones,right.seek(t).modeling.bones));}
  finally{left.dispose();right.dispose();}
}

const selected={bones:'end',count:2};
test('保留常规全局外力。临时试力可原位重烘整个短层或长层的一小段',()=>{
  const m=fixture(),short={id:'gust',from:.4,to:.6,layer:true,tolerance:.08};
  const global=edit(m,short);
  assert.deepEqual(global.command.commands.map(c=>c.op),['constraint.set','constraint.set','motion-clip','motion-layer']);
  assert.ok(delta(m,global.draft.model,[.39,.75]).every(d=>d>3));
  for(const [base,range] of [[short,short],[{id:'gust',layer:true,tolerance:.08},take]]){
    const old=edit(m,base,selected).draft.model;
    const {result,draft,command}=edit(old,{...range,refresh:true,isolate:true});
    assert.deepEqual(command.commands.map(c=>c.op),['property-set','property-set']);
    const {from,to}=range,refresh=result.dynamics.bake.refresh;
    assert.deepEqual(refresh.range,[from,to]);
    assert.equal(refresh.bridgeBase,range===short?undefined:'current');
    assert.ok(refresh.outsideChecks>=4&&refresh.outsideError<1e-8);
    const saved=documentSession(json(draft.model));
    assert.deepEqual(saved.model.rig,old.rig);
    assert.deepEqual(saved.model.animation.layers,old.animation.layers);
    const exterior=Array.from({length:241},(_,i)=>i/240).filter(t=>t<from||t>=to);
    const error=delta(old,saved.model,[...exterior,neighbor64(from,-1),neighbor64(to,1),from]);
    assert.ok(Math.max(...error)<1e-8);
    assert.ok(delta(old,saved.model,[.56])[0]>1);
    if(range===short){
      const same=edit(saved.model,{id:'gust',refresh:true,isolate:true,tolerance:.08});
      assert.ok(delta(saved.model,same.draft.model,[.41,.43,.56,.585]).every(d=>d<1e-5));
    }
    saved.dispatch({op:'undo'});
    assert.deepEqual(saved.model.animation,old.animation);
    saved.dispatch({op:'redo'});
    assert.deepEqual(saved.model.animation,json(draft.model.animation));
  }
});

test('共享片段只在倒放的第二次出现时试力，两次返修保留源、原有两次引用和未选时段',()=>{
  const old=documentSession(edit(fixture(),{id:'old',tolerance:.08},selected).draft.model);
  old.dispatch({op:'motion-layer',id:'one',clip:'old',start:0,end:.3,offset:.5,rate:.45});
  old.dispatch({op:'motion-layer',id:'two',clip:'old',start:.35,end:.82,rate:-1.1,offset:.8});
  const first=edit(old.model,{...take,instance:'two'});
  const again=edit(json(first.draft.model),{id:'gust',isolate:true,refresh:true,instance:'two'},{...chain,forceX:1200});
  for(const p of [first,again]){
    const {model}=p.draft,{instance}=p.result.dynamics.bake.refresh;
    assert.deepEqual(instance.local,[.646,.393]);
    assert.equal(instance.followsSource,false);
    assert.deepEqual(model.rig,old.model.rig);
    assert.deepEqual(model.animation.clips.slice(0,-1),old.model.animation.clips);
    assert.deepEqual(model.animation.layers.slice(0,-1),old.model.animation.layers);
    assert.equal(model.animation.layers.at(-1).id,'fix.two.gust');
    assert.ok(delta(old.model,model,[.4,1,.49,.1,.72,.75,.3,0,.85,neighbor64(.72,-1)]).every(d=>d<1e-8));
  }
  const repeat=edit(json(first.draft.model),{id:'gust',isolate:true,refresh:true,instance:'two',tolerance:.08});
  assert.deepEqual(repeat.draft.model.animation,first.draft.model.animation);
  assert.ok(delta(first.draft.model,again.draft.model,[.56])[0]>2);
  const saved=documentSession(json(again.draft.model));
  saved.dispatch({op:'undo'});
  assert.deepEqual(saved.model.animation,json(first.draft.model.animation));
});

test('临时新增预设支持硬切，误用明确拒绝且不写入',()=>{
  const m=fixture(),before=structuredClone(m);
  const {draft,result}=edit(m,{...take,bridgeFrames:0},{...chain,preset:'ribbon',id:'trial'});
  const {refresh}=result.dynamics.bake;
  assert.equal(refresh.bridgeFrames,0);assert.equal(refresh.trial,undefined);
  assert.deepEqual(draft.model.rig,m.rig);
  assert.ok(delta(m,draft.model,[.49])[0]>5);
  assert.deepEqual(delta(m,draft.model,[.48,.72,.75]),[0,0,0]);
  assert.throws(()=>edit(draft.model,{...take,id:'other'}),/另有最终姿态写入/);
  assert.throws(()=>edit(m,take,selected),/临时外力/);
  for(const [spec,expected] of [[{isolate:1},/布尔/],[{layer:false},/挂回主轴/],[{from:.71},/衔接帧/],[{bridgeFrames:-1},/非负整数/]])
    assert.throws(()=>edit(m,{...take,...spec}),expected);
  assert.deepEqual(m,before);
});

test('未穿套装的隐藏约束或骨不能用试力选中，原有持久编辑仍能改静态底值',()=>{
  const m=fixture(),one={...chain,count:1};
  const outfit={id:'summer',choices:{},constraints:['drag.end']};
  m.rig.outfits=[outfit];
  assert.throws(()=>edit(m,take,one),e=>e.at==='dynamics.id'&&e.message.includes('drag.end'));
  const saved=edit(m,undefined,one).draft.model;
  assert.equal(saved.rig.constraints.find(c=>c.id==='drag.end').forceX,-1450);
  outfit.bones=['end'];
  assert.throws(()=>edit(m,take,{...one,preset:'ribbon',id:'trial'}),e=>e.at==='dynamics.bones'&&e.message.includes('end'));
  m.rig.outfitStack=['summer'];
  assert.equal(edit(m,take,one).result.dynamics.trialConstraints,1);
});

test('衔接点的真实阶跃不能当成零权连续边界合并',()=>{
  for(const [t,mode,direction] of [[.49,'inverseStep',1],[.72,'step',-1]]){
    const m=fixture(),edge=neighbor64(t,direction);
    m.animation.propertyTracks[0].keys=[[0,11],[t-.01,22,mode],[t,48,mode],[t+.01,28],[1,-5]];
    const {draft}=edit(m,take);
    const actor=run(m);
    try{assert.ok(deviation(m,actor.seek(t).modeling.bones,actor.seek(edge).modeling.bones)>5);}
    finally{actor.dispose();}
    assert.ok(delta(m,draft.model,[t,edge]).every(d=>d<take.tolerance));
  }
});
