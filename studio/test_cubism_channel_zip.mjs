import assert from 'node:assert/strict';
import test from 'node:test';
import {base,display,earring,archive,reopen,response} from './test_cubism_channel_fixture.mjs';
import {prepareImport,exportFormat} from './interop.mjs';

const parameters=pack=>pack.assets.find(a=>a.role==='parameters').data;
const peak=rows=>Math.max(...rows.map(q=>Math.abs(q[2])));

test('Cubism 迁移包 · 空工程恢复无键的组成员与仅供物理输出的通道，标准文件不写原生范围',async()=>{
  const s=earring(),before=structuredClone(s.model),pack=await archive(s.model),saved=parameters(pack);
  assert.deepEqual(s.model,before);
  assert.deepEqual(pack.assets.find(a=>a.role==='display').data,display);
  for(const [role,format] of [['motion','motion3'],['physics','physics3']])
    assert.deepEqual(pack.assets.find(a=>a.role===role).data,exportFormat(s.model,'cubism-'+format).data);
  assert.equal(saved.ParamAngleX.min,-30);
  assert.equal(saved.ParamAngleX.studio.min,-1);
  assert.equal(saved.ParamAngleY.studio.channel,'pitch');
  assert.equal(saved.ParamEarring.studio.channel,'swing');
  const {dest,report}=reopen(pack);
  assert.deepEqual(report.display.created,['yaw','pitch','swing']);
  assert.deepEqual(report.display.requiresRanges,[]);
  assert.deepEqual(report.physics.losses,[]);
  assert.equal(report.physics.chains.length,1);
  assert.deepEqual(dest.model.rig.parameters,s.model.rig.parameters);
  assert.deepEqual(dest.model.rig.parameterGroups,s.model.rig.parameterGroups);
  const original=response(s.model);
  assert.ok(peak(original)>18);
  assert.deepEqual(response(dest.model),original);
  dest.dispatch({op:'undo'});
  assert.deepEqual(Object.keys(dest.model.rig.parameters),[]);
  assert.equal(dest.model.rig.pendulums,undefined);
  dest.dispatch({op:'redo'});
  assert.deepEqual(response(dest.model),original);
  const filtered=reopen(await archive(s.model,{ids:[]}));
  assert.equal(filtered.report.clips.length,0);
  assert.equal(filtered.report.physics.chains.length,1);
});

test('Cubism 迁移包 · 互换 ID 后按稳定通道复用已改名的目标，改键、重打包再开',async()=>{
  const s=earring();
  s.dispatch({op:'param.rename',map:{yaw:'pitch',pitch:'yaw',swing:'坠子'}});
  const target=base({yaw:1,swing:80});
  target.dispatch({op:'param.rename',map:{yaw:'转头',swing:'右坠'}});
  const {dest,report}=reopen(await archive(s.model),target);
  assert.deepEqual(report.display.bindings,{ParamAngleX:'转头',ParamAngleY:'pitch',ParamEarring:'右坠'});
  assert.deepEqual(response(dest.model),response(s.model));
  dest.dispatch({op:'motion-key',name:'转头',clip:'turn',time:1,value:.35,curve:'linear'});
  const {dest:next}=reopen(await archive(dest.model));
  assert.deepEqual(next.model.rig.parameterGroups[0].members,['yaw','pitch','swing']);
  assert.equal(next.model.animation.clips[0].tracks.yaw[1][1],.35);
  const after=response(next.model);
  assert.ok(peak(after)>5&&peak(after)<6);
  assert.deepEqual(after,response(dest.model));
  assert.deepEqual(exportFormat(next.model,'cubism-cdi3').data,display);
});

test('Cubism 迁移包 · 反向改绑和量程缩放作用于动作、物理输入及输出，显式跳过不会接错同名参数',async()=>{
  const s=earring(),pack=await archive(s.model),other=base({look:1,charm:40});
  const map={ParamAngleX:{target:'look',source:[-30,30],invert:true},
    ParamEarring:{target:'charm',source:[-80,80],invert:true}};
  const prior=structuredClone(other.model.rig.parameters);
  const {dest,report}=reopen(pack,other,{map});
  assert.deepEqual(report.physics.losses,[]);
  assert.equal(dest.model.rig.pendulums[0].inputs[0].gain,-24);
  for(const id of Object.keys(prior))assert.deepEqual(dest.model.rig.parameters[id],prior[id]);
  const result=response(dest.model,['look','pitch','charm']).map(([v,p,w])=>[-v,p,-2*w]);
  const expected=response(s.model);
  assert.ok(result.every((row,i)=>row.every((v,j)=>v===expected[i][j])));
  const skip=reopen(pack,base({yaw:1}),{map:{ParamAngleX:false}});
  assert.equal(skip.report.physics.chains.length,0);
  assert.match(skip.report.physics.losses.join(),/输入 yaw.*跳过/);
  const scale=reopen(pack,base(),{parameters:{ParamAngleX:{min:-30,max:30,default:0}}});
  assert.equal(scale.dest.model.rig.parameters.ParamAngleX.max,30);
  assert.equal(scale.dest.model.rig.pendulums[0].inputs[0].parameter,'ParamAngleX');
});

test('Cubism 迁移包 · 同一物理通道改为两个目标时提示冲突，点名稳定通道才恢复',async()=>{
  const s=earring(),second=structuredClone(display);
  second.Parameters.push({Id:'Alternate',Name:'Alternate',GroupId:'Head'});
  const alias={target:'yaw',source:[-30,30]};
  s.dispatch(prepareImport(s.model,'cubism-cdi3',second,{map:{ParamEarring:'swing',Alternate:alias}}).command);
  const pack=await archive(s.model),map={Alternate:{...alias,target:'other'}};
  const {report}=reopen(pack,base({other:1}),{map});
  assert.equal(report.physics.chains.length,0);
  assert.match(report.losses.join(),/物理通道 yaw.*map/);
  const linked=reopen(pack,base({other:1}),{map:{...map,yaw:'other'}});
  assert.equal(linked.dest.model.rig.pendulums[0].inputs[0].parameter,'other');
});

test('Cubism 迁移包 · 旧包仍可导入匹配模板，无依据的空稿、损坏范围与非法 ID 不自行补齐',async()=>{
  const s=earring(),pack=await archive(s.model),old=structuredClone(pack),meta=parameters(old);
  for(const id in meta){
    delete meta[id].studio;
    if(!Object.keys(meta[id]).length)delete meta[id];
  }
  const blank=reopen(old);
  assert.deepEqual(blank.report.display.requiresRanges,['ParamAngleY','ParamEarring']);
  assert.equal(blank.report.physics.chains.length,0);
  const restored=reopen(old,base({yaw:1,pitch:1,swing:80}),{map:{ParamEarring:'swing'}});
  assert.deepEqual(response(restored.dest.model,['yaw','swing']),response(s.model,['yaw','swing']));
  parameters(pack).ParamAngleY.studio.channel='__proto__';
  parameters(pack).ParamEarring.studio.max=-81;
  const bad=reopen(pack);
  assert.deepEqual(bad.report.display.requiresRanges,['ParamAngleY','ParamEarring']);
  assert.equal(Object.hasOwn(bad.dest.model.rig.parameters,'__proto__'),false);
  assert.deepEqual(Object.keys(bad.dest.model.rig.parameters),['yaw']);
});
