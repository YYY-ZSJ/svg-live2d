import assert from 'node:assert/strict';
import test from 'node:test';
import {documentSession} from './model.mjs';
import {prepareEdit,reviewFrames} from './ai-task.mjs';
import {createInstance,loadModel} from './web-runtime.mjs';
import {at,invert} from './geometry.mjs';
import {restBoneFrames} from './skeleton.mjs';
import {neighbor64} from './bake-grid.mjs';
import {cape} from './example-cape.mjs';
import {tassel} from './examples/bridged-tassel.mjs';
import {weightedSilk} from './examples/weighted-silk.mjs';
import {findItems} from './ai-query.mjs';

const reopen=m=>documentSession(JSON.parse(JSON.stringify(m)));
const plan=(s,bones,bake)=>prepareEdit(s,{dynamics:{bones,bake}});
const ticks=times=>times.flatMap(t=>[neighbor64(t,-1),t,neighbor64(t,1)]);
const distance=([x,y],[u,v])=>Math.hypot(x-u,y-v);

function replay(models,times,check){
  const actors=models.map(m=>createInstance(loadModel(JSON.parse(JSON.stringify(m))),{physicsClock:'timeline'}));
  try{
    for(const t of times)check(t,...actors.map(actor=>actor.seek(t).modeling));
  }finally{for(const actor of actors)actor.dispose();}
}

test('S06 · 披风急停时负向尖角超差，按整个刚性绘片收紧减键',()=>{
  const source=cape(),s=reopen(source);
  const bake={id:'brake',space:'local',from:1.4,to:2.3,layer:true,tolerance:.1};
  const old=plan(s,'cloth3',bake);
  const edit=plan(s,'cloth3',{...bake,marks:['capeTail']});
  const proof=edit.result.dynamics.bake;
  assert.equal(old.result.dynamics.bake.marks,undefined);
  assert.ok(old.result.dynamics.bake.maxError<.1);
  assert.equal(proof.marks.count,4);
  assert.ok(proof.refinement.initialError>.1&&proof.maxError<.1);
  assert.equal(proof.refinement.initialWorst.target,'capeTail');
  assert.deepEqual(edit.times,[1.4,proof.worst.time,proof.refinement.initialWorst.time,2.3].sort((a,b)=>a-b));
  assert.deepEqual(reviewFrames(source,{times:[2,1.5]},[],null,proof),[2,1.5]);
  assert.deepEqual(old.times,[0,2.5,5,7.5]);
  const original=structuredClone(s.model.animation);
  s.dispatch(edit.command);
  const stored=reopen(s.model);
  assert.deepEqual(stored.model.animation.clips.at(-1).propertyTracks.map(r=>r.target),['cloth3']);
  assert.deepEqual(stored.model.animation.events,original.events);
  stored.dispatch({op:'undo'});assert.deepEqual(stored.model.animation,original);
  stored.dispatch({op:'redo'});assert.deepEqual(stored.model.animation,s.model.animation);
  const rest=invert(restBoneFrames(s.model.rig.bones).world.get('cloth3'));
  const points=[[17,106],[6,143],[66,171],[6,171],[6,106],[66,106]].map(p=>at(rest,p));
  const times=[...Array.from({length:1729},(_,i)=>(2688+i)/1920),...ticks([1.4,1.6,2.3])];
  let before=0,after=0,bounds=0;
  replay([source,old.draft.model,stored.model],times,(time,a,b,c)=>{
    assert.deepEqual(c.bonePhysics,a.bonePhysics);
    if(time<1.4||time>=2.3)assert.deepEqual(c.bones,a.bones);
    for(const [index,p] of points.entries()){
      const [u,v,w]=[a,b,c].map(frame=>at(frame.bones.cloth3,p));
      if(index===0){before=Math.max(before,distance(u,v));after=Math.max(after,distance(u,w));}
      bounds=Math.max(bounds,distance(u,w));
    }
  });
  assert.ok(before>.1&&after<.04&&bounds<.04,JSON.stringify({before,after,bounds}));
  console.log(JSON.stringify({case:'cape',samples:times.length,before,after,bounds}));
});

function shortHandle(){
  const source=tassel();
  source.rig.bones.find(b=>b.id==='tag').length=8;
  source.rig.constraints.find(c=>c.bone==='tag').tip=[0,93];
  return source;
}

test('A08 · 短柄长坠按圆坠中心核验，保留重烘窗外手修',()=>{
  const source=shortHandle();
  const s=reopen(source),point=[0,93],marks=[{target:'tassel',point}];
  const bake={id:'stop',space:'world',from:.49,to:.95,layer:true,tolerance:.04};
  const old=plan(s,'tag',bake),edit=plan(s,'tag',{...bake,marks});
  const proof=edit.result.dynamics.bake;
  assert.equal(proof.marks.count,1);
  assert.deepEqual(proof.refinement.initialWorst.point,point);
  assert.ok(old.result.dynamics.bake.maxError<.04);
  const saved=reopen(edit.draft.model),times=Array.from({length:1921},(_,i)=>i/1920);
  let before=0,after=0;
  replay([source,old.draft.model,saved.model],times,(time,a,b,c)=>{
    const [u,v,w]=[a,b,c].map(frame=>at(frame.bones.tag,point));
    before=Math.max(before,distance(u,v));after=Math.max(after,distance(u,w));
  });
  assert.ok(before>.11&&after<.01);
  const keys=structuredClone(saved.model.animation.clips.at(-1).propertyTracks[0].keys);
  const key=keys.find(k=>k[0]>.08&&k[0]<.23);
  key[1][2]+=.12;
  saved.dispatch({op:'property-set',id:'final-tag',clip:bake.id,value:{keys}});
  const prior=structuredClone(saved.model);
  const update=plan(saved,'tag',{id:bake.id,refresh:true,from:.51,to:.82,tolerance:.04,marks});
  const check=update.result.dynamics.bake;
  assert.equal(check.refresh.beforeWorst.target,'tassel');
  assert.ok(check.refresh.beforeError>10);
  saved.dispatch(update.command);
  const fixed=reopen(saved.model);
  let inner=0,outer=0;
  replay([source,prior,fixed.model],[...times,...ticks([.51,.82])].reverse(),(time,a,b,c)=>{
    const [u,v,w]=[a,b,c].map(frame=>at(frame.bones.tag,point));
    if(time<.51||time>.82)outer=Math.max(outer,distance(v,w));
    else inner=Math.max(inner,distance(u,w));
  });
  assert.ok(inner<.04&&outer<1e-8);
  fixed.dispatch({op:'undo'});assert.deepEqual(fixed.model.animation,prior.animation);
  console.log(JSON.stringify({case:'tassel',samples:times.length,before,after,inner,outer}));
});

test('A08 · 临时外力的试力和衔接均约束圆坠中心，重开后原约束不动',()=>{
  const source=shortHandle(),s=reopen(source),marks=[{target:'tassel',point:[0,93]}];
  const bake={id:'fresh',from:.49,to:.82,space:'world',tolerance:.08,isolate:true,marks};
  const edit=prepareEdit(s,{dynamics:{bones:'tag',id:'drag.tag',forceX:-1450,space:'parent',bake}});
  const proof=edit.result.dynamics.bake;
  assert.equal(proof.refresh.trial.worst.target,'tassel');
  assert.equal(proof.worst.target,'tassel');
  assert.ok(proof.refresh.trial.error+proof.maxError<bake.tolerance);
  assert.equal(proof.refresh.outsideError,0);
  assert.deepEqual(s.model,source);
  s.dispatch(edit.command);
  assert.deepEqual(reopen(s.model).model.rig,source.rig);
});

test('S06 · 排除无关的周期滑块，仍检查跨层级驱动材料的滑块',()=>{
  const m=tassel();
  m.rig.parameters.clock.repeat=true;
  m.rig.bones.push({id:'other',x:0,y:0,length:20,angle:0});
  m.animation.clips[0].propertyTracks[0].target='other';
  const bake={id:'trim',from:.49,to:.69,marks:['tassel']};
  const proof=plan(reopen(m),'fold',bake).result.dynamics.bake;
  assert.equal(proof.boneSliders,undefined);
  m.rig.skins.find(s=>s.target==='tassel').weights={tag:.7,other:.3};
  assert.throws(()=>plan(reopen(m),'fold',bake),/滑块 dial 使用周期参数 clock/);
});

const panel=slider=>documentSession(weightedSilk(slider));

for(const slider of [false,true])test('S06 · 内部加权顶点和三微秒的'+(slider?'滑块':'主轴')+' Deform',()=>{
  const s=panel(slider),bake={id:'press',layer:true,tolerance:.1};
  const apply=marks=>plan(s,'handle',{...bake,marks});
  const old=apply(),edit=apply(['woven']),info=edit.result.dynamics.bake;
  assert.equal(info.marks.count,5);
  assert.equal(info.refinement.initialWorst.vertex,4);
  assert.equal(info.refinement.initialWorst.target,'silk');
  assert.ok(info.holds>=4&&info.marks.maxError<=.1);
  if(slider)assert.ok(info.boneSliderKeys>=2);
  const local=apply([{target:'silk',point:[85,50]}]).result.dynamics.bake;
  assert.equal(local.marks.count,1);
  assert.deepEqual(local.refinement.initialWorst.point,[85,50]);
  assert.ok(Math.abs(local.refinement.initialError-info.refinement.initialError*.5)<1e-9);
  const times=[...Array.from({length:1921},(_,i)=>i/1920),...ticks([.444771,.444772,.444774])];
  let before=0,after=0,flashes=0;
  replay([s.model,old.draft.model,edit.draft.model],times,(time,a,b,c)=>{
    const dx=a.properties.deforms.woven[4][0];
    if(dx===12)flashes++;
    assert.deepEqual(c.properties.deforms,a.properties.deforms);
    const [u,v,w]=[a,b,c].map(frame=>at(frame.bones.handle,[170+dx,100]));
    before=Math.max(before,.7*distance(u,v));
    after=Math.max(after,.7*distance(u,w));
  });
  assert.ok(flashes>0&&before>2&&after<.1);
  console.log(JSON.stringify({case:'woven',slider,samples:times.length,flashes,before,after}));
});

test('A08 · 无效材料地址在提交前报错，预检不修改原稿',()=>{
  const s=panel(false),original=structuredClone(s.model);
  for(const marks of [[],[null],['missing'],[{target:'silk',points:[]}],[{target:'silk',point:[262,0]}],[{target:'silk',point:[0,Infinity]}]]){
    assert.throws(()=>plan(s,'handle',{id:'cut',marks}),err=>err.at.startsWith('dynamics.bake.marks')&&!!err.hint);
  }
  assert.deepEqual(s.model,original);
});

test('查披风的同名槽位、绘片与蒙皮，只在详情提供短权重，不影响分页和字段选择',()=>{
  const m=cape(),query={q:'capeTail',limit:1};
  const plain=findItems(m,query),first=findItems(m,{...query,detail:true});
  assert.equal(plain.items[0].weights,undefined);
  assert.equal(first.total,plain.total);
  assert.equal(first.next,1);
  assert.deepEqual(first.items[0].weights,{cloth3:1});
  const second=findItems(m,{...query,detail:true,cursor:1});
  assert.equal(second.items[0].kind,'slots');
  assert.equal(second.items[0].weights,undefined);
  const direct={kind:'skins',ids:['capeTail'],detail:true};
  assert.deepEqual(findItems(m,direct).items[0].weights,{cloth3:1});
  assert.deepEqual(findItems(m,{...direct,select:['target']}).items,[{id:'capeTail',target:'capeTail'}]);
  const table=findItems(m,{kind:'skins',q:'capeTail',detail:'table'});
  assert.deepEqual(table.rows[0][table.cols.indexOf('weights')],{cloth3:1});
  const mesh=panel(false).model;
  assert.deepEqual(findItems(mesh,{kind:'skins',q:'woven',detail:true}).items[0].peakWeights,{base:1,handle:.7});
  const weights={a:1,b:2,c:3,d:4,e:5,f:6,g:7,h:0};
  m.rig.skins.find(s=>s.id==='capeTail').weights=weights;
  const row=findItems(m,direct).items[0];
  assert.equal(row.bones,7);
  assert.deepEqual(Object.keys(row.weights),['g','f','e','d','c']);
  assert.equal(row.weights.g,.25);
  assert.equal(weights.g,7);
});
