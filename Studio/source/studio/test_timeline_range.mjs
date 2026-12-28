import test from 'node:test';
import assert from 'node:assert/strict';
import {documentSession} from './model.mjs';
import {modelingFixture} from './test_modeling_fixture.mjs';
import {regularCage} from './keyforms.mjs';
import {sampleAuthoredMotion} from './motion-runtime.mjs';
import {propertySampler} from './property-tracks.mjs';
import {materialSampler} from './material-model.mjs';
import {copyKeys} from './timeline-key-block.mjs';
import {keyRef} from './timeline-timing.mjs';
import {keyTime,timelineRows} from './timeline-rows.mjs';

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-7,x+' ≠ '+y);
const move={op:'motion-range',clip:'strike',from:0,to:1,end:16/24};
function fixture(){
  const m=modelingFixture(),clip='strike';
  m.rig.skins[0].vertexWeights=m.rig.skins[0].mesh.vertices.map(()=>({upper:.4,lower:.6}));
  const s=documentSession(m);
  const property=(id,kind,target,channel,keys)=>({op:'property-set',clip,id,value:{kind,target,channel,keys}});
  const points=m.rig.skins[0].mesh.vertices;
  const hit=[{id:'hit',name:'命中',time:.5},{id:'sound',name:'金属',time:.5}];
  s.dispatch({op:'batch',commands:[
    {op:'motion-clip',id:clip,duration:1,tracks:{turn:[[0,0],[.5,24],[1,0]]},events:hit},
    property('wrist','bone','lower','angle',[[0,0],[.5,55],[1,0]]),
    property('follow','constraint','joint-limit','mix',[[0,.5],[.5,1],[1,.5]]),
    property('depth','order','depth','sequence',[[0,null],[.5,['red','teal']],[1,null]]),
    property('cuff','deform','woven','offsets',[[0,points.map(()=>[0,0])],[.5,points.map(([x,y])=>[x/8,y/2,{lower:[2,3]}])],[1,points.map(()=>[0,0])]]),
    {op:'material-set',owner:'clip',id:'shine',clip,value:{target:'gold',keys:[{at:0,alpha:0},{at:.5,alpha:1},{at:1,alpha:0}]}},
    {op:'motion-clip',id:'guard',duration:2}
  ]});
  return s;
}

test('A02 · 七类轨一次写入空片段，24→16 帧，保留来源，重开后可一次撤销',()=>{
  const s=fixture(),m=s.model,before=structuredClone(m.animation);
  s.dispatch({...move,copy:true,targetClip:'guard'});
  const [src,dst]=m.animation.clips;
  assert.deepEqual(src,before.clips[0]);
  assert.equal(timelineRows(dst).length,7);
  for(const r of timelineRows(dst)){
    near(keyTime(r.keys[r.type==='events'?0:1]),1/3);
  }
  const reread=documentSession(JSON.parse(JSON.stringify(m)));
  reread.dispatch({op:'undo'});assert.deepEqual(reread.model.animation,before);
  reread.dispatch({op:'redo'});assert.deepEqual(reread.model.animation,m.animation);
});

test('A02 · 不连续多轨精确选择、事件同帧独立移动、冲突保护及显式覆盖',()=>{
  const s=fixture(),m=s.model,origin=structuredClone(m.animation);
  const cmd={...move,from:.5,to:.5,start:.75,end:.75,items:[
    {row:'bone:wrist',time:.5},{row:'events',time:.5,event:'hit'},{row:'material:shine',time:.5}
  ],curve:[.2,1.4,.7,1]};
  s.dispatch(cmd);
  const clip=m.animation.clips[0];
  assert.deepEqual(clip.events.map(e=>[e.id,e.time]),[['sound',.5],['hit',.75]]);
  assert.deepEqual(clip.propertyTracks[0].keys[1],[.75,55,cmd.curve]);
  assert.deepEqual(clip.materials[0].keys[1],{at:.75,alpha:1,curve:cmd.curve});
  assert.deepEqual(clip.tracks,origin.clips[0].tracks);
  assert.throws(()=>s.dispatch(cmd),/不在源区间/);
  s.dispatch({op:'undo'});assert.deepEqual(m.animation,origin);
  const conflict={...cmd,start:1,end:1};
  assert.throws(()=>s.dispatch(conflict),/冲突/);
  assert.deepEqual(m.animation,origin);
  s.dispatch({...conflict,replace:true});
  assert.equal(m.animation.clips[0].propertyTracks[0].keys.length,2);
  assert.equal(m.animation.clips[0].propertyTracks[0].keys.at(-1)[1],55);
});

test('A02 · 按静止姿态与材料面跨轨镜像，骨长不同，15→45 点并保留分骨修形',()=>{
  const s=fixture(),m=s.model;
  s.dispatch({op:'skeleton.set',value:{id:'other',length:98,x:0,y:0,angle:130,parent:null}});
  s.dispatch({op:'skin.set',value:{id:'wide',target:'torso',mesh:regularCage(12,50,214,60,8,4),weights:{lower:1}}});
  const zero=m.rig.skins.at(-1).mesh.vertices.map(()=>[0,0]);
  const rows=[['mirror','bone','other','angle',130],['stretch','deform','wide','offsets',zero]];
  for(const [id,kind,target,channel,value] of rows)
    s.dispatch({op:'property-set',clip:'guard',id,value:{kind,target,channel,keys:[[2,value]]}});
  s.dispatch({op:'motion-key',clip:'guard',name:'smile',time:2,value:0});
  const targets={'param:turn':'param:smile','bone:wrist':'bone:mirror','deform:cuff':'deform:stretch'};
  s.dispatch({...move,copy:true,targetClip:'guard',mirror:true,targets,rows:Object.keys(targets)});
  const dst=m.animation.clips[1];
  near(dst.tracks.smile[1][1],(65-24)/130);
  near(dst.propertyTracks[0].keys[1][1],75);
  const points=dst.propertyTracks[1].keys[1][1];
  assert.equal(points.length,45);
  m.rig.skins.at(-1).mesh.vertices.forEach(([x,y],i)=>{
    const [dx,dy,extra]=points[i];
    near(dx,-2*(104-(x-12)/2)/8);near(dy,(y-50-30)/2);
    near(extra.lower[0],-4);near(extra.lower[1],4.5);
  });
});

test('A02 · 主轴缩放时片段放置、速率、淡入和淡出同步变化',()=>{
  const s=fixture(),m=s.model;
  s.dispatch({op:'motion-layer',id:'action',clip:'strike',start:.5,end:2.5,rate:.5,fadeIn:.4,fadeOut:.2});
  const before=structuredClone(m);
  s.dispatch({op:'motion-range',from:0,to:3,end:2,resize:true});
  const [a,b]=[before,m].map(model=>{
    const props=propertySampler(model),colors=materialSampler(model);
    return t=>[sampleAuthoredMotion(model,t).turn,props(t).bones.lower?.angle??0,colors({},{animation:true,time:t}).get('gold')?.[6]??1];
  });
  for(let i=0;i<=360;i++){
    const values=a(i/120);
    b(i/180).forEach((n,j)=>near(n,values[j]));
  }
});

test('A02 · 剪切七类轨后粘贴到空片段，不依赖原键或旧列表序号',()=>{
  const s=fixture(),m=s.model,original=structuredClone(m.animation);
  const [clip]=m.animation.clips;
  const items=timelineRows(clip).flatMap(row=>row.keys.map(k=>keyRef(row,k)));
  const block=copyKeys(clip,items);
  s.dispatch({op:'motion-keys-remove',clip:'strike',items});
  assert.equal(timelineRows(m.animation.clips[0]).length,0);
  const cut=structuredClone(m.animation);
  s.dispatch({op:'motion-keys-paste',block:JSON.parse(JSON.stringify(block)),time:.25,clip:'guard'});
  const rows=timelineRows(m.animation.clips[1]),before=timelineRows(original.clips[0]);
  assert.equal(rows.length,7);
  for(const [i,row] of rows.entries()){
    assert.equal(row.id,before[i].id);
    for(const [j,k] of row.keys.entries()){
      near(keyTime(k),keyTime(before[i].keys[j])+.25);
      if(Array.isArray(k))assert.deepEqual(k.slice(1),before[i].keys[j].slice(1));
    }
  }
  const again=documentSession(JSON.parse(JSON.stringify(m)));
  again.dispatch({op:'undo'});assert.deepEqual(again.model.animation,cut);
  again.dispatch({op:'undo'});assert.deepEqual(again.model.animation,original);
});

test('A02 · 混合删除仅处理选中帧，事件同刻不覆盖，粘贴冲突原子撤回',()=>{
  const s=fixture(),m=s.model,clip=m.animation.clips[0];
  const items=[{row:'bone:wrist',time:.5},{row:'events',time:.5,event:'hit'}];
  const block=copyKeys(clip,items),before=structuredClone(m);
  const paste={op:'motion-keys-paste',block,clip:'strike',time:1};
  assert.throws(()=>s.dispatch(paste),/冲突/);
  assert.deepEqual(m,before);
  s.dispatch({...paste,time:.75});
  assert.deepEqual(clip.events.map(e=>e.id),['hit','sound','hit-copy-1']);
  s.dispatch({op:'motion-keys-remove',clip:'strike',items});
  assert.deepEqual(clip.events.map(e=>e.id),['sound','hit-copy-1']);
  assert.deepEqual(clip.propertyTracks[0].keys,[[0,0],[.75,55],[1,0]]);
  const saved=structuredClone(m);
  assert.throws(()=>s.dispatch({op:'motion-keys-remove',clip:'strike',items}),/不存在/);
  assert.throws(()=>s.dispatch({op:'motion-keys-remove',items:[]}),/选择/);
  assert.throws(()=>s.dispatch({...paste,time:1.1}),/超出/);
  assert.deepEqual(m,saved);
  s.dispatch({...paste,replace:true});
  assert.deepEqual(clip.propertyTracks[0].keys.at(-1),[1,55]);
  assert.equal(clip.events.at(-1).id,'hit');
  s.dispatch({...paste,time:.5});
  assert.equal(clip.events[1].id,'hit-copy-2');
});

test('A02 · 陈旧拓扑和损坏片段不能污染目标轨或撤销历史',()=>{
  const s=fixture(),m=s.model,clip=m.animation.clips[0],before=structuredClone(m);
  const block=copyKeys(clip,[{row:'deform:cuff',time:.5}]);
  block.propertyTracks[0].topology+='changed';
  const paste={op:'motion-keys-paste',clip:'strike',time:.6,block};
  assert.throws(()=>s.dispatch(paste),/拓扑/);
  assert.throws(()=>s.dispatch({...paste,block:{events:[]}}),/没有可粘贴/);
  assert.throws(()=>s.dispatch({...paste,block:{tracks:{turn:[[0,9999]]}}}),/数值/);
  assert.deepEqual(m,before);
});
