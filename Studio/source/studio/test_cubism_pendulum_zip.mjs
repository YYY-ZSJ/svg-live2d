import test from 'node:test';
import assert from 'node:assert/strict';
import {base,earring,archive,reopen,response} from './test_cubism_channel_fixture.mjs';
import {collectCubism} from './cubism-files.mjs';
import {exportAssets} from './cubism-assets.mjs';
import {exportFormat} from './interop.mjs';
import {queryAsset} from './interop-asset-query.mjs';

function tuned(){
  const s=earring(),value=structuredClone(s.model.rig.pendulums[0]);
  Object.assign(value,{initial:'cycle',warmup:.4,wind:[13,-8],gravity:[8,18],mixParameter:'pitch'});
  Object.assign(value.segments[0],{rest:14,limit:23,inertia:.17});
  value.inputs[0].center=.22;
  s.dispatch({op:'pendulum.set',value});
  return s;
}

function small(stage){
  const s=base({driver:1,tail:2,tip:2});
  s.dispatch({op:'motion-clip',id:'turn',duration:2,tracks:{driver:[[0,-.6,'linear'],[1,.6,'linear'],[2,-.6]]}});
  s.dispatch({op:'pendulum.set',value:stage});
  return s;
}
const spring=()=>small({id:'Tail',input:'driver',wind:.2,gravity:-.1,
    segments:[{output:'tail',gain:.8,frequency:2,damping:.3,initial:'cycle'},
      {output:'tip',gain:1.4,frequency:3,damping:.35,initial:'cycle'}]});
const gust=()=>small({id:'Wind',solver:'planar',initial:'rest',warmup:.1,wind:[1,0],gravity:[0,60],
    inputs:[{parameter:'driver',channel:'windX',gain:90}],
    segments:[{length:9,rest:6,inertia:.12,outputs:[{output:'tail',channel:'angle',gain:.03},{output:'tip',channel:'x',gain:.2}]}]});

const peak=rows=>Math.max(...rows.map(p=>Math.abs(p[2])));
function sameValues(actual,expected){
  assert.equal(actual.length,expected.length);
  assert.ok(actual.every((row,i)=>row.every((v,j)=>v===expected[i][j])));
}
const query=(data,...args)=>queryAsset('',{format:'cubism-model3',data},args);

test('原生摆链迁移 · 保留调校和混合参数，重开再改、撤销、二次打包不改变原始工程',async()=>{
  const s=tuned(),before=structuredClone(s.model),pack=await archive(s.model),snapshot=structuredClone(pack);
  const standard=exportFormat(s.model,'cubism-physics3');
  assert.deepEqual(standard.data,pack.assets.find(a=>a.role==='physics').data);
  assert.match(standard.report.losses.join(),/限角/);
  assert.equal(query(pack).nativePendulums,1);
  assert.deepEqual(query(pack,'params','assets.json').rows.map(row=>row.id),['pitch','yaw','swing']);
  const {dest,report}=reopen(pack);
  assert.equal(report.physics.native,true);
  assert.deepEqual(report.physics.losses,[]);
  assert.deepEqual(pack,snapshot);
  assert.deepEqual(s.model,before);
  assert.deepEqual(dest.model.rig.pendulums,before.rig.pendulums);
  const values=response(before);
  assert.ok(peak(values)>1.9);
  assert.deepEqual(response(dest.model),values);
  const value=structuredClone(dest.model.rig.pendulums[0]);
  value.segments[0].rest=-12;
  dest.dispatch({op:'pendulum.set',value});
  const edited=response(dest.model);
  assert.notDeepEqual(edited,values);
  dest.dispatch({op:'undo'});
  assert.deepEqual(response(dest.model),values);
  dest.dispatch({op:'redo'});
  const again=reopen(await archive(dest.model)).dest;
  assert.deepEqual(response(again.model),edited);
  assert.equal(again.model.rig.pendulums.length,1);
});

test('原生摆链迁移 · 旧包仍读取标准近似，外部清单不能注入原生参数',async()=>{
  const s=tuned(),pack=await archive(s.model),{pendulums}=pack;
  const changed=structuredClone(pack);
  changed.assets.find(a=>a.role==='physics').data.PhysicsSettings[0].Id='external';
  assert.deepEqual(reopen(changed).dest.model.rig.pendulums.map(c=>c.id),['Ring']);
  delete pack.pendulums;
  const legacy=reopen(pack);
  assert.match(legacy.report.physics.approximation,/小角度/);
  assert.ok(peak(response(legacy.dest.model))>18);
  const data=pack.assets.find(a=>a.role==='physics').data;
  const manifest={Version:3,FileReferences:{Physics:'old.physics3.json'},Pendulums:pendulums};
  const external=await collectCubism(manifest,()=>JSON.stringify(data));
  assert.equal(external.pendulums,undefined);
  assert.match(external.losses.join(),/Pendulums/);
});

test('原生摆链迁移 · 稳定通道反向映射作用于输入中心、输出增益和混合控制',async()=>{
  const s=tuned(),original=response(s.model);
  s.dispatch({op:'param.rename',map:{yaw:'turn',pitch:'weight',swing:'tag'}});
  const pack=await archive(s.model);
  function target(){
    const t=base({look:1,charm:40});
    t.dispatch({op:'param.set',id:'strength',value:{min:-1,max:1,default:.15,repeat:true,timePrecision:'float32'}});
    return t;
  }
  const map={ParamAngleX:{target:'look',source:[-30,30],invert:true},
    ParamAngleY:{target:'strength',source:[-30,30],invert:true},
    ParamEarring:{target:'charm',source:[-80,80],invert:true}};
  const {dest}=reopen(pack,target(),{map,prefix:'copy_'});
  const [chain]=dest.model.rig.pendulums;
  assert.equal(chain.id,'copy_Ring');
  assert.equal(chain.inputs[0].center,-.22);
  assert.equal(chain.mixParameter,'strength');
  const skipped=reopen(pack,target(),{map:{...map,ParamAngleY:false}});
  assert.match(skipped.report.physics.losses.join(),/混合参数 pitch.*跳过/);
  const linked=reopen(pack,target(),{map});
  const got=response(linked.dest.model,['look','strength','charm']).map(([x,y,z])=>[-x,y,-2*z]);
  sameValues(got,original);
});

test('原生摆链迁移 · 单轴串联和仅由风驱动的多输出链无需标准副本，方向与尺度可换',async()=>{
  for(const s of [spring(),gust()]){
    const pack=await archive(s.model);
    assert.equal(pack.assets.some(a=>a.role==='physics'),false);
    assert.match((await exportAssets(s.model)).report.physics.losses.join(),/独立 physics3/);
    const source=response(s.model,['driver','tail','tip']);
    assert.ok(peak(source)>.04);
    assert.deepEqual(response(reopen(pack).dest.model,['driver','tail','tip']),source);
    const map={driver:{target:'x',gain:-2},tail:{target:'y',gain:-2},tip:{target:'z',gain:.5}};
    const {dest}=reopen(pack,base({x:2,y:4,z:1}),{map});
    const result=response(dest.model,['x','y','z']).map(([x,y,z])=>[-x/2,-y/2,z*2]);
    sameValues(result,source);
  }
});

test('原生摆链迁移 · 缺输入、混合权重变域或重名不误装，缺少一路观测可保留其余输出',async()=>{
  const p=await archive(gust().model),partial=reopen(p,base(),{map:{tip:false}});
  assert.match(partial.report.physics.losses.join(),/输出 tip.*跳过/);
  assert.deepEqual(partial.dest.model.rig.pendulums[0].segments[0].outputs.map(o=>o.output),['tail']);
  assert.equal(reopen(p,base(),{map:{driver:false}}).report.physics.chains.length,0);
  const occupied=base({foreign:1});
  occupied.dispatch({op:'param.rename',map:{foreign:'driver'}});
  const blocked=reopen(p,occupied).report.physics;
  assert.equal(blocked.chains.length,0);
  assert.match(blocked.losses.join(),/输入 driver.*其他通道 foreign.*map/);
  p.pendulums.push(structuredClone(p.pendulums[0]));
  assert.match(reopen(p).report.physics.losses.join(),/已占用 Wind/);
  p.pendulums[0].segments[0].inertia=1.1;
  assert.match(reopen(p).report.physics.losses.join(),/角度限制无效/);
  p.pendulums={};
  assert.match(reopen(p).report.losses.join(),/原生摆链/);
  const mix=reopen(await archive(tuned().model),base({weight:1}),{map:{pitch:{target:'weight',gain:-1}}});
  assert.match(mix.report.physics.losses.join(),/保持单位和方向/);
  const scaled=reopen(await archive(spring().model),base({other:2}),{map:{tail:{target:'other',gain:-1}}});
  assert.match(scaled.report.physics.losses.join(),/共用外力/);
});
