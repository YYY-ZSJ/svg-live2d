import test from 'node:test';
import assert from 'node:assert/strict';
import {base,archive,reopen} from './test_cubism_channel_fixture.mjs';
import {collectCubism} from './cubism-files.mjs';
import {prepareImport,exportFormat} from './interop.mjs';
import {queryAsset} from './interop-asset-query.mjs';
import {loadModel,createInstance} from './web-runtime.mjs';

const expression={Type:'Live2D Expression',FadeInTime:.11,FadeOutTime:.26,
  Parameters:[{Id:'ParamAngleX',Value:9,Blend:'Add'}]};

function pair(){
  const s=base({yaw:1});
  for(const [id,duration] of [['glance',.75],['linger',1.25]])
    s.dispatch(prepareImport(s.model,'cubism-exp3',expression,{id,duration}).command);
  return s;
}

function stage(){
  const s=base();
  s.dispatch({op:'motion-settings',duration:8,loop:false});
  return s;
}

function playback(s,id,name='yaw'){
  const a=createInstance(loadModel(s.model));
  try{
    a.play(0,id);
    return Array.from({length:361},(_,i)=>a.update(i?1/240:0).pose[name]);
  }finally{a.dispose();}
}

const times=s=>s.model.animation.clips.map(c=>c.duration);
const clips=assets=>queryAsset('',{format:'cubism-model3',data:assets},['clips']).rows;

test('Cubism 迁移包 · 表情时长独立于目标工程，淡出随原局部时钟，重开改长可撤回',async()=>{
  const source=pair(),pack=await archive(source.model),{dest,report}=reopen(pack,stage());
  assert.deepEqual(times(dest),[.75,1.25]);
  assert.deepEqual(clips(pack).map(c=>c.duration),times(source));
  assert.deepEqual(report.clips.map(c=>c.duration),times(source));
  for(const id of ['glance','linger']){
    const direct=exportFormat(source.model,'cubism-exp3',{id}).data;
    assert.deepEqual(pack.assets.find(row=>row.id===id).data,direct);
    assert.equal(Object.hasOwn(direct,'Duration'),false);
    assert.deepEqual(playback(dest,id),playback(source,id));
  }
  assert.equal(playback(dest,'glance')[216],0);
  assert.equal(playback(dest,'linger')[216],.3);
  dest.dispatch({op:'motion-clip',id:'glance',duration:1.1});
  const copy=reopen(await archive(dest.model),stage()).dest;
  assert.deepEqual(times(copy),[1.1,1.25]);
  assert.deepEqual(playback(copy,'glance'),playback(dest,'glance'));
  dest.dispatch({op:'undo'});
  assert.deepEqual(times(dest),[.75,1.25]);
  dest.dispatch({op:'redo'});
  assert.deepEqual(times(dest),[1.1,1.25]);
});

test('Cubism 迁移包 · 显式秒数优先，旧包和独立外部表情沿用目标项目长度，坏条目单独提示',async()=>{
  const source=pair(),pack=await archive(source.model);
  assert.deepEqual(times(reopen(pack,stage(),{duration:.42}).dest),[.42,.42]);
  const rows=pack.assets.filter(a=>a.role==='expression');
  delete rows[0].duration;
  assert.deepEqual(times(reopen(pack,stage()).dest),[8,1.25]);
  rows[1].duration=-1;
  const {dest,report}=reopen(pack,stage());
  assert.deepEqual(times(dest),[8]);
  assert.match(report.losses.join(),/2\.exp3\.json.*时长/);
  const manifest={Version:3,FileReferences:{Expressions:[{Name:'Short',File:'one.exp3.json',Duration:.2,TimeKeys:{ParamAngleX:[[0,0]]}}]}};
  const ordinary=await collectCubism(manifest,()=>JSON.stringify(expression)),template=base({yaw:1});
  template.dispatch({op:'motion-settings',duration:3});
  assert.deepEqual(times(reopen(ordinary,template).dest),[3]);
  assert.equal(clips(ordinary)[0].duration,undefined);
  assert.equal(ordinary.assets[0].timeKeys,undefined);
});

function glance(){
  const source=pair();
  for(const [time,value] of [[.25,.82],[.55,.06]])
    source.dispatch({op:'motion-key',clip:'glance',name:'yaw',time,value,curve:'linear'});
  return source;
}

test('Cubism 迁移包 · 原生表情时间键可再编辑，独立 exp3 仍输出所选时刻及损失',async()=>{
  const s=glance(),before=structuredClone(s.model),id='glance',time=.25;
  const direct=exportFormat(s.model,'cubism-exp3',{id,time});
  assert.match(direct.report.losses.join(),/ParamAngleX.*一个时间点/);
  assert.ok(Math.abs(direct.data.Parameters[0].Value-24.6)<1e-12);
  const pack=await archive(s.model,{time}),entry=pack.assets.find(a=>a.id===id);
  assert.deepEqual(s.model,before);
  assert.deepEqual(entry.data,direct.data);
  assert.equal(Object.hasOwn(entry.data,'TimeKeys'),false);
  assert.equal(clips(pack)[0].expressionKeys,3);
  assert.equal(clips(pack)[1].expressionKeys,undefined);
  const params=queryAsset('',{format:'cubism-model3',data:pack},['params']).rows;
  assert.equal(params.find(p=>p.file===entry.name).keys,3);
  const {dest,report}=reopen(pack,stage());
  assert.deepEqual(report.clips[0].losses,[]);
  const original=playback(s,id);
  assert.deepEqual(playback(dest,id),original);
  dest.dispatch({op:'motion-key',clip:id,name:'yaw',time,value:-.45,curve:'linear'});
  const edited=playback(dest,id);
  assert.ok(Math.abs(edited[60]+.45)<1e-12);
  dest.dispatch({op:'undo'});
  assert.deepEqual(playback(dest,id),original);
  dest.dispatch({op:'redo'});
  const copy=reopen(await archive(dest.model),stage()).dest;
  assert.deepEqual(playback(copy,id),edited);
  assert.deepEqual(playback(copy,'linger'),playback(s,'linger'));
  const map={ParamAngleX:{target:'yaw',source:[-30,30],range:[1,-1]}};
  const inverted=reopen(pack,base({yaw:1}),{map}).dest;
  assert.ok(Math.abs(playback(inverted,id)[60]+.82)<1e-12);
});

test('Cubism 迁移包 · 双眼逆向映射的分立键、乘法、阶跃和贝塞尔按原生曲线重开',async()=>{
  const s=base(),id='wink';
  for(const name of ['blink','blush'])
    s.dispatch({op:'param.set',id:name,value:{min:0,max:1,default:name==='blink'?0:.2}});
  const data={...expression,Parameters:[
    {Id:'ParamEyeLOpen',Value:.75,Blend:'Overwrite'},
    {Id:'ParamEyeROpen',Value:.85,Blend:'Overwrite'},
    {Id:'ParamCheek',Value:2,Blend:'Multiply'}]};
  const {command}=prepareImport(s.model,'cubism-exp3',data,{id,duration:.75});
  const [clip]=command.commands;
  clip.tracks.blink.push([.3,.04,'step'],[.55,.45,'linear']);
  clip.mix.channels.blink.partner.keys.push([.22,.89,'inverseStep'],[.6,.4]);
  clip.tracks.blush.push([.25,1.1,[.6,.1,.7,.9]],[.57,.4,'smooth']);
  s.dispatch(command);
  const pack=await archive(s.model),{dest}=reopen(pack),[restored]=dest.model.animation.clips;
  assert.equal(clips(pack)[0].expressionKeys,9);
  assert.deepEqual(restored.mix.channels.blink.partner.keys,clip.mix.channels.blink.partner.keys);
  assert.deepEqual(restored.tracks.blush,clip.tracks.blush);
  for(const name of ['blink','blush']){
    const a=playback(s,id,name),b=playback(dest,id,name);
    assert.ok(a.every((v,i)=>Math.abs(v-b[i])<1e-12));
  }
});

test('Cubism 迁移包 · 缩短裁掉时间键或遇到损坏字段时，按参数定位，不影响其他表情',async()=>{
  const pack=await archive(glance().model),entry=pack.assets.find(a=>a.id==='glance');
  const shorter=reopen(pack,stage(),{duration:.35});
  assert.deepEqual(times(shorter.dest),[.35]);
  assert.match(shorter.report.losses.join(),/ParamAngleX.*0\.35/);
  entry.timeKeys.Bad=[[0,1]];
  assert.match(reopen(pack).report.clips[0].losses.join(),/Bad.*同名/);
  for(const bad of [[],[[0,9],[0,0]],[[.2,0],[.1,9]],[[.2,null]],[[0,9,[2,0,0,1]]]]){
    entry.timeKeys={ParamAngleX:bad};
    const {dest,report}=reopen(pack);
    assert.deepEqual(times(dest),[1.25]);
    assert.match(report.losses.join(),/1\.exp3\.json.*ParamAngleX.*时间键/);
  }
  const template=base();
  template.dispatch({op:'param.set',id:'yaw',value:{min:-1,max:1,default:0,timePrecision:'float32'}});
  entry.timeKeys={ParamAngleX:[[.25,9],[.2500000001,1]]};
  assert.match(reopen(pack,template).report.losses.join(),/ParamAngleX.*递增/);
  entry.timeKeys='bad';
  assert.equal(clips(pack)[0].expressionKeys,undefined);
  assert.match(reopen(pack).report.losses.join(),/TimeKeys/);
});
