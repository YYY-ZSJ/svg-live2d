import test from 'node:test';
import assert from 'node:assert/strict';
import {base,archive,reopen} from './test_cubism_channel_fixture.mjs';
import {presets,browSamples,onStage} from './test_cubism_preset_fixture.mjs';
import {collectCubism} from './cubism-files.mjs';
import {exportAssets} from './cubism-assets.mjs';
import {exportFormat} from './interop.mjs';
import {queryAsset} from './interop-asset-query.mjs';
import {motionEventsBetween} from './motion-events.mjs';

const entry=(pack,id='lift')=>pack.assets.find(a=>a.id===id);
const clip=(s,id='lift')=>s.model.animation.clips.find(c=>c.id===id);
const read=(data,format='cubism-model3')=>queryAsset('test',{data,format},['clips']).rows;
const update={op:'expression-set',id:'lift',values:{brow:.36}};
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,a+' vs '+b);

test('原生交接 · 静态预设用标准 exp3，事件和曲线用 motion3，原生身份只记在清单',async()=>{
  const s=presets(),before=structuredClone(s.model),pack=await archive(s.model);
  const plain=entry(pack),answer=entry(pack,'answer');
  assert.deepEqual(read(pack).map(a=>[a.id,a.native]),[['lift','expression'],['wave','motion'],['answer','expression']]);
  assert.equal(plain.timeKeys,undefined);
  assert.deepEqual(plain.data,exportFormat(s.model,'cubism-exp3',{id:'lift'}).data);
  assert.deepEqual(answer.data,exportFormat(s.model,'cubism-motion3',{id:'answer'}).data);
  assert.ok(answer.data.Curves[0].Segments.includes(.6088));
  assert.deepEqual(answer.data.UserData,[{Time:.5,Value:'应声'}]);
  assert.deepEqual(s.model,before);
  const {dest,report}=reopen(pack);
  for(const c of report.clips)assert.deepEqual(c.losses,[]);
  assert.equal(clip(dest).performance.kind,'expression');
  assert.equal(clip(dest,'answer').performance.kind,'expression');
  assert.equal(clip(dest,'wave').performance,undefined);
  assert.equal(clip(dest,'wave').mix,undefined);
  assert.deepEqual(read(dest.model,'studio').map(c=>c.native),['expression',undefined,'expression']);
  const live=onStage(dest.model,'lift',true);
  assert.deepEqual(motionEventsBetween(live,0,1).map(e=>[e.elapsed,e.name]),[[.5,'应声']]);
});

test('原生交接 · 两轮重开后按相同线性淡变与叠加层逐刻核验，旧包沿用外部混合',async()=>{
  const s=presets(),pack=await archive(s.model),{dest}=reopen(pack),again=reopen(await archive(dest.model)).dest;
  const old=structuredClone(pack);
  for(const a of old.assets)delete a.native;
  const prior=reopen(old).dest;
  assert.throws(()=>prior.dispatch(update),/另一种片段/);
  near(browSamples(prior.model,'lift')[30],.08786796564403573);
  for(const [id,accent] of [['lift',false],['wave',false],['answer',false],['lift',true]]){
    const before=browSamples(s.model,id,accent);
    if(id!=='answer'&&!accent)near(before[30],.15);
    for(const stage of [dest,again]){
      const actual=browSamples(stage.model,id,accent);
      actual.forEach((v,i)=>near(v,before[i]));
    }
  }
});

test('原生交接 · 保留明示别名，按原 ID 换表情、撤回、重做，再次改名交付',async()=>{
  const pack=await archive(presets().model,{map:{brow:'LiftY'}}),{dest}=reopen(pack);
  dest.dispatch(update);
  assert.equal(clip(dest).tracks.brow[0][1],.36);
  dest.dispatch({op:'undo'});
  assert.equal(clip(dest).tracks.brow[0][1],.8);
  dest.dispatch({op:'redo'});
  dest.dispatch({op:'param.rename',map:{brow:'arch'}});
  const data=JSON.parse(JSON.stringify(dest.model)),again=await archive(data);
  assert.deepEqual(entry(again).data.Parameters,[{Id:'LiftY',Value:.36,Blend:'Overwrite'}]);
  assert.equal(entry(again,'wave').data.Curves[0].Id,'LiftY');
  const renamed=await archive(data,{map:{arch:'NewY'}});
  assert.equal(entry(renamed).data.Parameters[0].Id,'NewY');
  const target=base({other:1});
  const re=reopen(again,target,{map:{LiftY:{target:'other',gain:-1}}}).dest;
  assert.equal(clip(re).tracks.other[0][1],-.36);
  assert.deepEqual(entry(await archive(re.model)).data.Parameters,entry(again).data.Parameters);
});

test('原生交接 · 标准文件改起止值、静态值、时间柄和事件文本后按新内容重开',async()=>{
  const pack=await archive(presets().model),answer=entry(pack,'answer').data;
  entry(pack).data.Parameters[0].Value=.24;
  const curve=answer.Curves[0].Segments;
  curve[1]=-.06;
  curve[3]=.26;
  curve[4]=.43;
  curve[curve.length-1]=-.35;
  answer.UserData[0].Value='回应';
  const {dest}=reopen(pack);
  assert.deepEqual(clip(dest).tracks.brow,[[0,.24,'linear']]);
  const again=await archive(dest.model);
  assert.deepEqual(entry(again).data,entry(pack).data);
  const edited=entry(again,'answer').data;
  edited.Curves[0].Segments.forEach((v,i)=>near(v,curve[i]));
  assert.deepEqual(edited.UserData,answer.UserData);
});

test('原生交接 · 乘加、淡变、循环或标记冲突保留外部混合，普通文件不能冒认预设',async()=>{
  const pack=await archive(presets().model);
  for(const [id,change] of [
    ['lift',a=>a.data.Parameters[0].Blend='Add'],
    ['lift',a=>a.data.Parameters[0].Blend='Multiply'],
    ['lift',a=>a.data.FadeInTime=.25],
    ['wave',a=>a.data.Meta.Loop=true],
    ['wave',a=>a.data.Curves[0].FadeOutTime=.28],
    ['lift',a=>a.native='motion'],
    ['wave',a=>a.native='unknown']
  ]){
    const file=structuredClone(pack);
    change(entry(file,id));
    const {dest,report}=reopen(file);
    assert.match(report.clips.find(r=>r.id===id).losses.join(),/沿用文件/);
    assert.ok(clip(dest,id).mix);
    assert.equal(clip(dest,id).performance,undefined);
    assert.deepEqual(entry(await archive(dest.model),id).data,entry(file,id).data);
  }
  const info={Version:3,FileReferences:{Expressions:[{Name:'lift',File:'e.exp3.json',Native:'expression'}]}};
  const outside=await collectCubism(info,()=>JSON.stringify(entry(pack).data));
  assert.equal(outside.assets[0].native,undefined);
  const {dest}=reopen(outside,base({brow:1}));
  assert.equal(clip(dest,'exp_lift').performance,undefined);
  assert.equal(clip(dest,'exp_lift').mix.source,'cubism-exp3');
});

test('原生交接 · 连续导入两个不同别名的同名预设后，两个片段的映射各自保留',async()=>{
  const s=presets(),pick=name=>archive(s.model,{ids:['lift'],map:{brow:name}});
  const {dest}=reopen(await pick('First'));
  const list=async()=>(await archive(dest.model)).assets.filter(a=>a.role==='expression').map(a=>[a.id,a.data.Parameters[0].Id]);
  reopen(await pick('Second'),dest);
  assert.deepEqual(await list(),[['lift','First'],['lift_2','Second']]);
  dest.dispatch({op:'undo'});
  assert.deepEqual(await list(),[['lift','First']]);
  dest.dispatch({op:'redo'});
  assert.deepEqual(await list(),[['lift','First'],['lift_2','Second']]);
});

test('原生交接 · 预设的非文本事件附加数据明确报告为损失',async()=>{
  const s=presets();
  s.dispatch({op:'motion-event',clip:'lift',id:'badge',name:'badge',time:.5,payload:{art:'blue'}});
  const {report}=await exportAssets(s.model);
  assert.match(report.clips.find(r=>r.id==='lift').losses.join(),/badge.*文本/);
});
