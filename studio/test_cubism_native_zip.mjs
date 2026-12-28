import test from 'node:test';
import assert from 'node:assert/strict';
import {base,earring,archive,reopen,response} from './test_cubism_channel_fixture.mjs';
import {prepareImport,exportFormat} from './interop.mjs';
import {exportAssets} from './cubism-assets.mjs';
import {loadModel,createInstance} from './web-runtime.mjs';
import {channelId} from './parameter-id.mjs';

function swapped(){
  const s=base({yaw:1,pitch:1});
  const keys=value=>[[0,0,'linear'],[.5,value,'linear'],[1,0]];
  s.dispatch({op:'motion-clip',id:'wave',duration:1,tracks:{yaw:keys(.9),pitch:keys(-.8)}});
  s.dispatch({op:'param.rename',map:{yaw:'pitch',pitch:'yaw'}});
  return s;
}

function poses(s){
  const x=createInstance(loadModel(s.model));
  const names=['yaw','pitch'].map(id=>channelId(s.model.rig.parameters,id));
  try{
    x.play(0,'wave');
    return Array.from({length:241},(_,i)=>{
      const pose=x.update(i?1/240:0).pose;
      return names.map(name=>pose[name]);
    });
  }finally{x.dispose();}
}
const motion=pack=>pack.assets.find(a=>a.role==='motion');
const curves=data=>data.Curves.map(c=>c.Id);

test('Cubism 迁移包 · 原生双轨互换 ID 后按稳定通道交接，独立文件仍沿用当前 ID',async()=>{
  const s=swapped(),before=structuredClone(s.model),pack=await archive(s.model),source=poses(s);
  assert.deepEqual(curves(exportFormat(s.model,'cubism-motion3',{id:'wave'}).data),['pitch','yaw']);
  assert.deepEqual(curves(motion(pack).data),['yaw','pitch']);
  assert.deepEqual(poses(reopen(pack).dest),source);
  const t=base({yaw:1,pitch:1,other:1});
  t.dispatch({op:'param.rename',map:{yaw:'turn',pitch:'nod',other:'yaw'}});
  const params=structuredClone(t.model.rig.parameters),{dest,report}=reopen(pack,t);
  assert.deepEqual(report.clips[0].losses,[]);
  assert.deepEqual(dest.model.rig.parameters.yaw,params.yaw);
  assert.equal(dest.model.rig.parameters.turn.channel,'yaw');
  assert.equal(dest.model.rig.parameters.nod.channel,'pitch');
  assert.deepEqual(poses(dest),source);
  assert.deepEqual(Object.keys(dest.model.animation.clips[0].tracks),['turn','nod']);
  dest.dispatch({op:'undo'});
  assert.equal(dest.model.animation.clips?.length??0,0);
  assert.deepEqual(dest.model.rig.parameters,params);
  dest.dispatch({op:'redo'});
  assert.deepEqual(poses(reopen(await archive(dest.model)).dest),source);
  assert.deepEqual(s.model,before);
});

test('Cubism 迁移包 · 同名但原通道缺失时拒绝误绑，显式改目标和跳过优先',async()=>{
  const pack=await archive(swapped().model);
  const target=()=>{
    const t=base({pitch:1,look:1});
    t.dispatch({op:'param.rename',map:{pitch:'yaw'}});
    return t;
  };
  const {report,dest}=reopen(pack,target());
  assert.match(report.display.losses.join(),/yaw.*占用.*map/);
  assert.match(report.clips[0].losses.join(),/yaw.*其他通道 pitch.*map/);
  assert.equal(dest.model.animation.clips[0].tracks.yaw[1][1],-.8);
  const map={yaw:'look',pitch:'yaw'};
  const rebound=reopen(pack,target(),{map});
  assert.deepEqual(rebound.report.clips[0].losses,[]);
  assert.equal(rebound.dest.model.animation.clips[0].tracks.look[1][1],.9);
  const skip=reopen(pack,target(),{map:{...map,yaw:false}});
  assert.deepEqual(Object.keys(skip.dest.model.animation.clips[0].tracks),['yaw']);
  const repeated=base();
  repeated.dispatch({op:'param.set',id:'pitch',value:{min:-1,max:1,default:0,repeat:true}});
  assert.match(reopen(pack,repeated).report.display.losses.join(),/pitch.*循环插值/);
  const bad=reopen(pack,target(),{map:{yaw:'look',pitch:'look'}});
  assert.match(bad.report.clips[0].losses.join(),/pitch.*冲突.*look/);
});

test('Cubism 迁移包 · 显式导出别名可回读，外部 ID 冲突保留原因',async()=>{
  const s=swapped(),map={yaw:'Up',pitch:'Side'},pack=await archive(s.model,{map});
  assert.deepEqual(curves(motion(pack).data),['Side','Up']);
  assert.deepEqual(poses(reopen(pack).dest),poses(s));
  const t=base({look:1});
  const {dest}=reopen(pack,t,{map:{Side:'look'}});
  assert.equal(dest.model.animation.clips[0].tracks.look[1][1],.9);
  const {report}=await exportAssets(s.model,{map:{yaw:'Up',pitch:'Up'}});
  assert.equal(report.clips.length,0);
  assert.match(report.losses.join(),/wave.*重复导出参数 Up/);
});

function extra(){
  const s=earring();
  for(const [time,value] of [[0,.15],[.5,.8],[1,-.7],[2,.15]])
    s.dispatch({op:'motion-key',name:'pitch',clip:'turn',time,value,curve:'linear'});
  s.dispatch({op:'param.rename',map:{pitch:'nod'}});
  return s;
}

test('Cubism 迁移包 · 补键后改名保留反向量程，二次换目标可编辑，插值不同逐项提示',async()=>{
  const s=extra(),pack=await archive(s.model),source=response(s.model);
  assert.deepEqual(curves(motion(pack).data),['ParamAngleX','ParamAngleY']);
  assert.equal(motion(pack).map.ParamAngleY.gain,-1/30);
  assert.deepEqual(response(reopen(pack).dest.model),source);
  const lookup=target=>({map:{ParamAngleY:{target,source:[-30,30],invert:true}}});
  const mismatched=reopen(pack,base({vertical:1}),lookup('vertical'));
  assert.match(mismatched.report.display.losses.join(),/ParamAngleY.*vertical.*循环插值.*时间精度/);
  const channels=['yaw','vertical','swing'],plain=response(mismatched.dest.model,channels);
  assert.ok(source.some((row,i)=>Math.abs(row[1]-plain[i][1])>1));
  const target=base();
  target.dispatch({op:'param.set',id:'vertical',value:{min:-1,max:1,default:.15,repeat:true,timePrecision:'float32'}});
  const {dest,report}=reopen(pack,target,lookup('vertical'));
  assert.deepEqual(report.display.losses,[]);
  assert.deepEqual(response(dest.model,channels),source);
  dest.dispatch({op:'motion-key',name:'vertical',clip:'turn',time:.5,value:.48});
  const another=reopen(await archive(dest.model),base({aim:1}),lookup('aim'));
  assert.equal(another.dest.model.animation.clips[0].tracks.aim[1][1],.48);
});

test('Cubism 迁移包 · 在表情片段上新补一轨，同用外部量程和可编辑时间键',async()=>{
  const s=earring(),data={Type:'Live2D Expression',Parameters:[{Id:'ParamAngleX',Value:9,Blend:'Add'}]};
  s.dispatch(prepareImport(s.model,'cubism-exp3',data,{id:'glance',duration:1}).command);
  for(const [time,value] of [[0,.25],[.5,.8]])
    s.dispatch({op:'motion-key',name:'pitch',clip:'glance',time,value,curve:'linear'});
  s.dispatch({op:'param.rename',map:{pitch:'nod'}});
  const pack=await archive(s.model),entry=pack.assets.find(a=>a.id==='glance');
  assert.equal(entry.timeKeys.ParamAngleY[1][1],-24);
  const {dest}=reopen(pack);
  assert.deepEqual(dest.model.animation.clips[1].tracks.pitch,s.model.animation.clips[1].tracks.nod);
});

test('Cubism 迁移包 · float32 撞时只隔离坏轨，事件和其他键可用，换双精度后完整恢复',async()=>{
  const source=base({yaw:1,pitch:1}),keys=[[0,0,'linear'],[.25,.7,'step'],[.2500000001,-.6,'linear'],[1,0]];
  source.dispatch({op:'motion-clip',id:'turn',duration:1,tracks:{yaw:keys,pitch:[[0,0,'linear'],[.3,.3]]},
    events:[{id:'tap',name:'tap',time:.25}]});
  const template=()=>{
    const t=base({look:1});
    t.dispatch({op:'param.set',id:'yaw',value:{min:-1,max:1,timePrecision:'float32'}});
    return t;
  };
  const pack=await archive(source.model),{dest,report}=reopen(pack,template());
  assert.match(report.clips[0].losses.join(),/yaw.*float32.*0\.25.*0\.2500000001.*改绑/);
  const [clip]=dest.model.animation.clips;
  assert.deepEqual(Object.keys(clip.tracks),['pitch']);
  assert.deepEqual(clip.tracks.pitch,source.model.animation.clips[0].tracks.pitch);
  assert.deepEqual(clip.events.map(e=>[e.name,e.time]),[['tap',.25]]);
  dest.dispatch({op:'undo'});
  assert.equal(dest.model.animation.clips?.length??0,0);
  const fixed=reopen(pack,template(),{map:{yaw:'look'}});
  assert.deepEqual(fixed.report.clips[0].losses,[]);
  assert.deepEqual(fixed.dest.model.animation.clips[0].tracks.look,keys);
  const next=Math.fround(.25000003);
  const adjacent={Version:3,Meta:{Duration:1},Curves:[{Target:'Parameter',Id:'yaw',Segments:[.25,.7,2,next,-.6]}]};
  const target=template();
  const keep=prepareImport(target.model,'cubism-motion3',adjacent);
  assert.deepEqual(keep.report.losses,[]);
  target.dispatch(keep.command);
  assert.equal(target.model.animation.clips[0].tracks.yaw[1][0],next);
});
