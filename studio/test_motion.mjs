import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {applyDataChange} from './change-data.mjs';
import {planMotion,validateMotion} from './motion-commands.mjs';
import {playbackTime,sampleMotion,sampleTrack} from './motion-runtime.mjs';
import {springPlayhead} from './dynamics-solver.mjs';

const readMouse=()=>JSON.parse(fs.readFileSync(new URL('./examples/mouse-head.svgrig.json',import.meta.url),'utf8'));
const close=(a,b,tol=1e-9)=>assert.ok(Math.abs(a-b)<=tol,`${a} ≠ ${b}`);
function fixture(){
  const model={pose:{p:2,q:0},rig:{parameters:{p:{min:-10,max:10},q:{min:-10,max:10}},physics:[]},animation:{duration:4,tracks:{}}};
  const index=new Map([['hair',['g']],['cloth',['path']],['pin',['use']]]);
  function issue(cmd){const ds=planMotion(model,index,cmd);for(const d of ds)applyDataChange(model,d,'after');return ds;}
  return {m:model,index,issue};
}

test('v1 mouse master tracks reproduce the old sampler at every original knot and 601 subframes',()=>{
  const m=readMouse();
  for(const [id,keys] of Object.entries(m.animation.tracks)) {
    for(const t of [...Array.from({length:601},(_,i)=>i*m.animation.duration/600),...keys.map(k=>k[0])]) {
      const j=keys.findIndex(k=>k[0]>=t);
      let expected=keys[j===0?0:keys.length-1][1];
      if(j>0){const [a,b]=keys.slice(j-1,j+1),u=(t-a[0])/(b[0]-a[0]);expected=a[1]+u*u*(3-2*u)*(b[1]-a[1]);}
      close(sampleMotion(m,t)[id],expected,1e-14);
    }
  }
  assert.deepEqual(playbackTime(m,5.25),{time:.25,ended:false});
  m.animation.loop=false;assert.deepEqual(playbackTime(m,8),{time:5,ended:true});
  assert.throws(()=>sampleMotion(m,NaN));
});

test('outgoing interpolation includes exact step boundaries and cubic timing uses x inversion',()=>{
  const keys=[[0,0,'step'],[1,8,'linear'],[2,4,[0,0,1,1]],[3,0]];
  assert.equal(sampleTrack(keys,.99999),0);assert.equal(sampleTrack(keys,1),8);
  assert.equal(sampleTrack(keys,1.25),7);close(sampleTrack(keys,2.37),2.52,2e-9);
  close(sampleTrack([[0,0,[.42,0,1,1]],[1,1]],.5),.3153568125,1e-9);
});

test('looping reverse clips start at their authored entrance and sample the correct side at a repeat',()=>{
  const {m,issue}=fixture();issue({op:'motion-clip',id:'flip',duration:1,tracks:{p:[[0,0,'linear'],[1,9]]}});
  issue({op:'motion-layer',id:'back',clip:'flip',offset:1,rate:-1,loop:true});
  assert.equal(sampleMotion(m,0).p,9);assert.equal(sampleMotion(m,1).p,9);assert.equal(sampleMotion(m,4).p,0);
});

test('变速只在切换方向且未指定入口时对调默认端点，已有偏移和旧反放原样保留',()=>{
  const {m,issue}=fixture();
  issue({op:'motion-clip',id:'look',duration:1,tracks:{p:[[0,-4,'linear'],[1,4]]}});
  const edit=patch=>issue({op:'motion-layer',id:'play',...patch});
  const pose=()=>[0,.25,.5,1,4].map(t=>sampleMotion(m,t).p);
  edit({clip:'look',rate:-2});
  assert.deepEqual(pose(),[4,0,-4,-4,-4]);
  edit({rate:1});
  assert.deepEqual(pose(),[-4,-2,0,4,4]);
  edit({rate:-1,offset:0});
  edit({rate:-2});
  assert.deepEqual(pose(),[-4,-4,-4,-4,-4]);
  edit({offset:.75,rate:1});
  edit({rate:-1});
  assert.deepEqual(pose(),[2,0,-2,-4,-4]);
  edit({offset:0,rate:1});
  edit({rate:-2,loop:true});
  assert.deepEqual(pose(),[4,0,4,4,-4]);
});

test('author clips, move keys, reverse, repeat and mix two layers in order without editing the SVG',()=>{
  const {m,index,issue}=fixture();
  issue({op:'motion-clip',id:'swing',duration:1,tracks:{p:[[0,0,'linear'],[1,10]]}});
  issue({op:'motion-clip',id:'blink',duration:1});issue({op:'motion-key',clip:'blink',name:'q',time:.4,value:8,curve:'step'});
  const change=issue({op:'motion-key-move',clip:'blink',name:'q',time:.4,to:.6});
  applyDataChange(m,change[0],'before');assert.equal(m.animation.clips[1].tracks.q[0][0],.4);
  applyDataChange(m,change[0],'after');
  issue({op:'motion-layer',id:'one',clip:'swing',start:.5,end:3,offset:1,rate:-2,loop:true,weight:.5,fadeIn:.5,mode:'add'});
  issue({op:'motion-layer',id:'two',clip:'blink',end:3});
  issue({op:'motion-key',clip:'blink',name:'p',time:0,value:1});
  assert.deepEqual(sampleMotion(m,1.25),{p:1,q:8});
  issue({op:'motion-layer-move',id:'two',to:0});close(sampleMotion(m,1.25).p,3.5);
  close(sampleMotion(m,.625).p,1+.75*10*.5*.25);
  assert.deepEqual(sampleMotion(m,3),m.pose);
  assert.throws(()=>issue({op:'motion-clip-remove',id:'swing'}));
  assert.throws(()=>issue({op:'motion-settings',duration:2}));assert.throws(()=>issue({op:'motion-key',name:'p',time:1,value:30}));
  issue({op:'motion-key-remove',clip:'blink',name:'q',time:.6});assert.equal('q' in m.animation.clips[1].tracks,false);
  validateMotion(m,index);const reopened=JSON.parse(JSON.stringify(m));assert.deepEqual(sampleMotion(reopened,.97),sampleMotion(m,.97));
});

test('underdamped, critical and overdamped springs have continuous cyclic velocity, deterministic seek and reset',()=>{
  const duration=3.113,drive=t=>12*Math.sin(t*2*Math.PI/duration);
  for(const damping of [.18,1,3.7]) {
    const setup={gain:1.1,frequency:1.7,damping,limit:30,initial:'cycle'}, track=springPlayhead(setup,duration,drive);
    const start=track.sample(0), finish=track.sample(duration);
    close(start.position,finish.position);close(start.velocity,finish.velocity);close(start.offset,finish.offset);
    const t=.87491, jumped=track.sample(t);track.reset();
    for(let k=0;k<47;k++)track.sample(t*k/47);
    assert.deepEqual(jumped,track.sample(t));
    assert.deepEqual(springPlayhead(setup,duration,drive).sample(t),jumped);
    const dt=1e-5, finiteDifference=(track.sample(t+dt).position-track.sample(t-dt).position)/(2*dt);
    close(jumped.velocity,finiteDifference,2e-5);
  }
});

test('after a driven ramp the mass overshoots and damping dissipates its velocity; constant input gives rest',()=>{
  const spec={gain:1,frequency:2,damping:.25,limit:40,initial:'rest'}, t=springPlayhead(spec,5,x=>Math.min(x/.2,1)*10);
  close(t.sample(0).velocity,0);assert.ok(t.sample(.1).offset<0);assert.ok(t.sample(.4).offset>0);
  assert.ok(Math.abs(t.sample(4.99).offset)<1e-4);assert.ok(Math.abs(t.sample(4.99).velocity)<.001);
  const constant=springPlayhead(spec,5,()=>6);assert.deepEqual(constant.sample(1.47),{input:6,position:6,velocity:0,offset:0});
});

test('spring records cross-reference real drawable IDs and survive reversible changes',()=>{
  const {m,issue,index}=fixture();
  const command={op:'physics-set',id:'inertia',target:'hair',driver:'p',kind:'bend',root:[1,2],tip:[3,9]};
  issue(command);validateMotion(m,index);
  assert.throws(()=>issue({...command,id:'dup'}));assert.throws(()=>issue({...command,driver:'missing'}));
  assert.throws(()=>issue({...command,tip:command.root}));assert.throws(()=>issue({...command,damping:0}));
  const change=issue({op:'physics-remove',id:'inertia'});assert.equal(m.rig.physics.length,0);
  applyDataChange(m,change[0],'before');assert.equal(m.rig.physics[0].target,'hair');
});
