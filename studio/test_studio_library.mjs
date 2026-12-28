import test from 'node:test';
import assert from 'node:assert/strict';
import {modelingFixture} from './test_modeling_fixture.mjs';
import {migrationFixture} from './test_retopology_fixture.mjs';
import {documentSession} from './model.mjs';
import {captureLibrary,importLibrary} from './binding-template.mjs';
import {makeSkeleton} from './skeleton.mjs';
import {at} from './geometry.mjs';
import {regularCage} from './keyforms.mjs';

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' ≠ '+b);
const measure=()=>[-3,-20,107,40];

test('A09 · 同工程跨拓扑复制单个格点，保留局部选区及源',()=>{
  const m=modelingFixture(),s=documentSession(m);
  s.dispatch({op:'skin.set',value:{id:'cloth',target:'torso',mesh:regularCage(0,0,214,80,8,4)}});
  const source=structuredClone(m.rig.forms[0]);
  s.dispatch({op:'form.set',value:{...source,id:'press',target:'torso',keys:[]}});
  const cmd={op:'form.transfer',id:'press',source:'bulge',from:[1,35],at:[1,35],vertices:[4],material:true};
  s.dispatch(cmd);
  const v=m.rig.forms.at(-1).keys[0].value.offsets;
  assert.equal(v.length,45);near(v[4][1],source.keys[0].value.offsets[2][1]*2);
  v.forEach(([x,y],i)=>{if(i!==4)assert.deepEqual([x,y],[0,0]);});
  assert.deepEqual(m.rig.forms[0],source);
  assert.throws(()=>s.dispatch({...cmd,vertexMap:[0]}),/只能选一种/);
});

test('A09 · 跨工程材料面按目标宽高镜像，关键形从 15 点插到 45 点',()=>{
  const a=modelingFixture(),b=modelingFixture(),src=a.rig.skins[0].mesh;
  a.rig.forms[0].keys[0].value.offsets=src.vertices.map(([x,y])=>[.05*x,y*.1]);
  const tpl=captureLibrary(a,{forms:['bulge']},measure),before=structuredClone(tpl);
  b.rig.forms=[];b.rig.skins[0]={id:'woven',target:'sleeve',mesh:regularCage(10,20,214,60,8,4),weights:{upper:1}};
  b.rig.parameters.press={min:-1,max:1};b.pose.press=0;
  const s=documentSession(b),result=importLibrary(b,s.index,tpl,()=>[10,20,214,60],{mirror:true,parameters:{smile:'press'}});
  assert.deepEqual(result.skipped,[]);s.dispatch(result.command);
  const [f]=b.rig.forms;assert.deepEqual(f.axes[0].keys,[-1,1]);assert.equal(f.axes[0].parameter,'press');
  b.rig.skins[0].mesh.vertices.forEach(([x,y],i)=>{
    const [u,v]=f.keys[0].value.offsets[i];
    near(u,-.1*(104-(x-10)/2));near(v,.15*((y-20)/1.5-20));
  });
  s.dispatch({op:'undo'});assert.deepEqual(b.rig.forms,[]);assert.deepEqual(before,tpl);
});

function armed(){
  const a=migrationFixture(),session=documentSession(a);
  a.rig.constraints=[];
  session.dispatch({op:'property-set',clip:'fold',id:'bend-wrist',value:{kind:'bone',target:'lower',channel:'angle',keys:[[0,0],[.5,30],[1,0]]}});
  session.dispatch({op:'motion-key',clip:'fold',name:'turn',time:.5,value:25});
  session.dispatch({op:'motion-event',clip:'fold',id:'hit',name:'contact',time:.47,payload:{power:4}});
  return a;
}

test('A09 · 两倍角色新建整副镜像骨架、权重、动作、事件与可编辑变形键，骨端逐度核对',()=>{
  const a=armed(),before=structuredClone(a),b=modelingFixture();
  const tpl=captureLibrary(a,{bones:['upper','lower'],skins:['woven'],forms:['bulge'],clips:['fold']},measure);
  assert.equal(tpl.source,undefined);assert.equal(tpl.history,undefined);
  b.view=[10,5,400,240];b.animation={duration:3,tracks:{}};
  b.pose={};b.rig={parameters:{},surfaces:[],strands:[],eyes:[],occlusion:[]};
  const s=documentSession(b),old=structuredClone(b);
  const r=importLibrary(b,s.index,JSON.parse(JSON.stringify(tpl)),()=>[-6,-40,214,80],{mirror:true,prefix:'m-',createParameters:true});
  assert.deepEqual(r.skipped,[]);s.dispatch(r.command);
  assert.equal(b.rig.bones.length,2);assert.equal(b.rig.skins[0].mesh.vertices.length,15);
  assert.deepEqual(b.rig.skins[0].weightLocks,{'m-upper':[0,5,10]});
  const original=makeSkeleton(a.rig),mirrored=makeSkeleton(b.rig);
  for(let bend=-60;bend<=60;bend++){
    const pose={bend,turn:22};
    const [x,y]=at(original(pose).world.get('lower'),[49,0]);
    const [u,v]=at(mirrored(pose).world.get('m-lower'),[98,0]);
    near(u,410-2*x);near(v,5+2*y);
  }
  const [clip]=b.animation.clips;
  assert.equal(clip.events[0].time,.47);assert.equal(clip.tracks.turn[0][1],25);
  assert.equal(clip.propertyTracks[1].keys[1][1],-30);
  near(clip.propertyTracks[0].keys[1][1][0][0],1.5);
  documentSession(JSON.parse(JSON.stringify(b)));
  s.dispatch({op:'property-key',clip:'m-fold',id:'bend-wrist',time:.5,value:-45});
  s.dispatch({op:'undo'});s.dispatch({op:'undo'});
  assert.deepEqual(old.rig,b.rig);assert.deepEqual(old.animation,b.animation);assert.deepEqual(a,before);
});

test('A09 · 仅迁动作时复用目标骨和网格，报告缺件，原骨和旧动作保持不动',()=>{
  const a=armed(),b=modelingFixture(),s=documentSession(b),old=structuredClone(b.rig);
  const tpl=captureLibrary(a,{clips:['fold']},measure);
  const r=importLibrary(b,s.index,tpl,measure,{parts:{sleeve:'missing'},bones:{lower:'upper'},mirror:true});
  assert.match(r.skipped.join(','),/missing/);
  s.dispatch(r.command);
  const [c]=b.animation.clips;
  assert.equal(c.propertyTracks.length,1);assert.equal(c.propertyTracks[0].target,'upper');
  assert.deepEqual(b.rig,old);
});
