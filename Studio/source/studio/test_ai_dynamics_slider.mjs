import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {documentSession} from './model.mjs';
import {planEdits} from './ai-edit.mjs';
import {motionEventsBetween} from './motion-events.mjs';
import {createInstance,loadModel} from './web-runtime.mjs';

const fixture=()=>JSON.parse(readFileSync(new URL('./examples/ai-latch.svgrig.json',import.meta.url)));
const reopen=m=>documentSession(JSON.parse(JSON.stringify(m)));
const hit=12*1001/24000;
const request=(space,edits={})=>({dynamics:{bones:'end',count:2,bake:{id:'shine',space,layer:true,tolerance:.08,...edits}}});

function tick(time,offset){
  const v=new Float64Array([time]);new BigUint64Array(v.buffer)[0]+=BigInt(offset);
  return v[0];
}

function ticks(centers){
  const times=new Set();
  for(const t of centers)for(let k=-3;k<=3;k++)times.add(tick(t,k));
  return [...times];
}

// Independent playback proof in drawing units. Probe the end and both axes
// after composing the chain, including display projection when present.
function replay(source,saved,times){
  const actors=[source,saved].map(m=>createInstance(loadModel(m),{physicsClock:'timeline'}));
  let peak=0,frame12=0,worst;
  try{
    for(const time of times){
      const [a,b]=actors.map(actor=>actor.seek(time).modeling);
      assert.deepEqual(a.bones.root,b.bones.root);
      assert.deepEqual(a.bonePhysics,b.bonePhysics);
      for(const {id,length} of source.rig.bones.slice(1)){
        for(const k of a.solvedBones?['solvedBones','bones']:['bones']){
          for(const [x,y] of [[0,0],[length,0],[0,length]]){
            const point=([u,v,r,s,p,q])=>[p+u*x+r*y,q+v*x+s*y];
            const [p,q]=point(a[k][id]),[r,s]=point(b[k][id]);
            const error=Math.hypot(p-r,q-s);
            if(time===hit)frame12=Math.max(frame12,error);
            if(error>peak){peak=error;worst={id,time};}
          }
        }
      }
    }
  }finally{actors.forEach(a=>a.dispose());}
  return {checks:times.length,peak,worst,frame12};
}

function apply(session,spec){
  const original=structuredClone(session.model),{command,preview}=planEdits(session,spec);
  assert.deepEqual(session.model,original);
  session.dispatch(command);
  return {session:reopen(session.model),proof:preview.dynamics.bake};
}

for(const space of ['world','local']){
  test('AI 绶带扣 · '+space+' 镜像父骨、限角和双空间外力，23.976 fps 第 12 帧及窄峰两侧可回放',t=>{
    const source=fixture(),{session,proof}=apply(documentSession(structuredClone(source)),request(space));
    const saved=structuredClone(session.model),take=saved.animation.clips.at(-1);
    assert.equal(proof.boneSliders,1);
    assert.ok(proof.boneSliderKeys>=2&&proof.boneSliderProbes<5000);
    assert.ok(proof.holds>=4&&proof.maxError<=.08);
    assert.ok(take.propertyTracks.every(r=>r.kind==='final'&&r.channel===space));
    assert.deepEqual(saved.rig,source.rig);
    assert.deepEqual(saved.animation.clips[0],source.animation.clips[0]);
    assert.deepEqual(motionEventsBetween(saved,0,1).map(e=>e.name),['hit']);
    const times=[hit,...ticks([.5003,.5007]),...Array.from({length:601},(_,i)=>(500200+i)/1e6),
      ...Array.from({length:1001},(_,i)=>((i*137)%1001)/1000)];
    const result=replay(source,saved,times);
    assert.ok(result.peak<=.08&&result.frame12<.001);
    session.dispatch({op:'undo'});
    assert.deepEqual(session.model.animation,source.animation);
    session.dispatch({op:'redo'});
    assert.deepEqual(session.model.animation,saved.animation);
    t.diagnostic(JSON.stringify({space,...result}));
  });
}

for(const move of [false,true])test('AI 绶带扣 · '+(move?'延后 10ms':'删去开合')+' 再重烘，核验旧峰和选区外姿态',t=>{
  const {session:s}=apply(documentSession(fixture()),request('world')),prior=structuredClone(s.model);
  const edit=move?{op:'slider.set',value:{...prior.rig.sliders[0],range:[.5091,.5141]}}:
    {op:'property-set',clip:'flip',id:'f',value:{keys:[[0,0],[1,0]]}};
  const {session,proof}=apply(s,{ops:[edit],dynamics:{bones:'end',count:2,
    bake:{id:'shine',refresh:true,from:.45,to:.57,tolerance:.08}}});
  const {refresh}=proof;
  assert.ok(refresh.beforeError>68&&proof.maxError<.08);
  if(move)assert.deepEqual(session.model.animation.clips[0],prior.animation.clips[0]);
  else assert.ok(refresh.beforeWorst.time>=.5003&&refresh.beforeWorst.time<.5007);
  assert.equal(refresh.outsideError,0);
  const released=structuredClone(session.model);
  released.animation.layers[0].enabled=false;
  const after=replay(released,session.model,[hit,.5105,...ticks([.5003,.5007,.5103,.5107]),
    ...Array.from({length:121},(_,i)=>(450+i)/1000)]);
  assert.ok(after.peak<.08);
  const outside=[0,.2,tick(.45,-1),tick(.57,1),.8,1];
  assert.ok(replay(prior,session.model,outside).peak<1e-10);
  const edited=structuredClone(session.model.animation);
  session.dispatch({op:'undo'});
  assert.deepEqual(session.model.animation,prior.animation);
  assert.deepEqual(session.model.rig,prior.rig);
  session.dispatch({op:'redo'});
  assert.deepEqual(session.model.animation,edited);
  assert.deepEqual(session.model.rig,released.rig);
  t.diagnostic(JSON.stringify({move,before:refresh.beforeError,at:refresh.beforeWorst,after,outside:refresh.outsideError}));
});

test('AI 骨滑块 · 逆序依赖控制、反放循环、显示投影和双精度折返点',()=>{
  const source=fixture(),{rig,animation}=source;
  rig.parameters.gain={min:0,max:1,default:0};source.pose.gain=0;
  Object.assign(rig.sliders[0],{parameter:'gain',range:[0,.2],loop:true,window:[1,0]});
  rig.sliders.push({id:'control',bone:'root',channel:'angle',range:[11,26],clip:'drive'});
  animation.clips.push({id:'drive',duration:1,tracks:{gain:[[0,0,'linear'],[1,1]]}});
  animation.propertyTracks[0].keys=[[0,11,'linear'],[1,26]];
  const tracks=animation.clips[0].propertyTracks;
  tracks[0].keys=[[0,0,'step'],[.5013,80,'step'],[.5017,0,'linear'],[1,0]];
  tracks.push({id:'p',kind:'projection',target:'end',channel:'scaleX',
    keys:[[0,1,'step'],[.5013,-.52,'step'],[.5017,1]]});
  const {session,proof}=apply(documentSession(structuredClone(source)),request('local'));
  assert.equal(proof.boneSliders,2);
  const times=[];
  for(let i=0;i<5;i++)for(const k of [.5013,.5015,.5017])times.push(...ticks([.2*(i+1-k)]));
  assert.ok(replay(source,session.model,times).peak<.08);
});

function oneTick(at){
  const m=fixture();
  m.rig.sliders[0].range=[0,1];
  m.animation.clips[0].propertyTracks[0].keys=[[0,0,'step'],[at,80,'step'],[tick(at,1),0,'linear'],[1,0]];
  return m;
}

test('AI 骨滑块 · 独占一个双精度时刻也可保留，局部时钟冲突须在试算指出',()=>{
  const m=oneTick(.5003),{session}=apply(documentSession(structuredClone(m)),request('world'));
  assert.ok(replay(m,session.model,ticks([.5003])).peak<.08);
  for(const t of [.78123456,tick(.78123456,-1)]){
    const session=documentSession(oneTick(t)),before=structuredClone(session.model);
    assert.throws(()=>planEdits(session,request('world',{from:.099999})),
      e=>e.at==='dynamics.bake'&&e.message.includes('0.78123')&&e.hint.includes('from'));
    assert.deepEqual(session.model,before);
  }
});

test('AI 骨滑块 · 线性靠拢到三至七个浮点时刻时保留峰顶与连续键',()=>{
  const at=.5003;
  for(const width of [1,2,3]){
    const m=oneTick(at);
    m.animation.clips[0].propertyTracks[0].keys=[[0,0],[tick(at,-width),0],[at,80],[tick(at,width),0],[1,0]];
    const {session}=apply(documentSession(structuredClone(m)),request('world'));
    assert.ok(replay(m,session.model,ticks([at])).peak<.08);
    const tracks=session.model.animation.clips.at(-1).propertyTracks;
    assert.ok(tracks.every(row=>row.keys.every(k=>k[2]==='linear')));
  }
});

test('AI 骨滑块 · 周期输入与循环预算明确拒写，无关控制不改变旧采样行为',()=>{
  const m=fixture(),spec=request('world');
  m.rig.parameters.clock.repeat=true;
  assert.throws(()=>planEdits(documentSession(m),spec),e=>e.at==='dynamics.bake'&&e.message.includes('dial')&&e.hint.includes('展开'));
  m.rig.bones.push({id:'tag',x:0,y:0,length:20,angle:0});
  m.animation.clips[0].propertyTracks[0].target='tag';
  const a=apply(documentSession(structuredClone(m)),spec).proof;
  m.rig.sliders=[];
  const b=apply(documentSession(m),spec).proof;
  assert.deepEqual(a,b);
  assert.equal(b.checks,963);assert.equal(b.holds,0);assert.ok(!('boneSliders' in b));
  const dense=fixture();
  Object.assign(dense.rig.sliders[0],{loop:true,range:[.2,.20000000001]});
  assert.throws(()=>planEdits(documentSession(dense),spec),
    e=>e.at==='dynamics.bake'&&e.message.includes('dial')&&e.hint.includes('拆分'));
});
