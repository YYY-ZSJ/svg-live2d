import test from 'node:test';
import assert from 'node:assert/strict';
import {cubicGuide,isHandle,checkCubic} from './guide-cubic.mjs';
import {guidePath,weightedGuide,pathGuide} from './skeleton-path.mjs';
import {shortest} from './skeleton-transform.mjs';

const norm=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const arc=[[0,0],[0,100],[100,100],[100,0]];
const curve=vertices=>weightedGuide({guide:{curve:'cubic',vertices}});

test('三次导向 · 已知弧长与切线的拱桥，外推和每段等速行程',()=>{
  // The speed is exactly 300(1 - 2t + 2t²).
  const bridge=curve(arc),flat=pathGuide(guidePath({vertices:arc,curve:'cubic'}));
  assert.equal(bridge.length,200);
  let position=0,angle=0,line=0;
  for(let i=0;i<=1200;i++){
    const t=i/1200,s=100*t*(3+t*(-3+2*t)),expected=[100*t*t*(3-2*t),300*t*(1-t)];
    const at=bridge.sample(s),bearing=Math.atan2(1-2*t,2*t*(1-t))*180/Math.PI;
    position=Math.max(position,norm(expected,at.point));
    angle=Math.max(angle,Math.abs(bearing-at.angle));
    line=Math.max(line,Math.abs(shortest(bearing-flat.sample(s*flat.length/200).angle)));
  }
  console.log({position,angle,line});
  assert.ok(position<2e-9&&angle<2e-9);
  assert.ok(norm(bridge.sample(-3).point,[0,-3])<1e-10);
  assert.ok(norm(bridge.sample(204).point,[100,-4])<1e-10);
});

function denseReference([a,b,c,d]){
  const count=1<<17,distances=new Float64Array(count+1);
  function point(t){
    const u=1-t;
    return [0,1].map(k=>u**3*a[k]+3*u*u*t*b[k]+3*u*t*t*c[k]+t**3*d[k]);
  }
  let last=a;
  for(let i=1;i<=count;i++){
    const p=point(i/count);
    distances[i]=distances[i-1]+norm(last,p);last=p;
  }
  return {length:distances[count],check:(guide,i)=>norm(point(i/count),guide.sample(distances[i]).point)};
}

test('三次导向 · 独立稠密折线核对急弯、回折、S 弯和重合手柄',()=>{
  let length=0,error=0;
  for(const vertices of [
    [[1,1],[75,1],[-52,119],[80,10]],
    [[0,0],[160,250],[25,-205],[110,5]],
    [[15,20],[15,20],[15,20],[400,24]],
    [[10,1],[50,19],[2,19],[70,0]],
    [[0,0],[90,0],[-70,0],[50,0]],
    [[0,0],[0,100],[0,0],[0,0]]
  ]){
    const guide=curve(vertices),reference=denseReference(vertices);
    length=Math.max(length,Math.abs(reference.length-guide.length));
    for(let i=0;i<=512;i++)error=Math.max(error,reference.check(guide,i*256));
  }
  console.log({curves:6,chordsPerCurve:131072,length,error});
  assert.ok(length<.0001&&error<.0001);
  assert.throws(()=>curve([[0,0],[0,0],[0,0],[0,0]]),/有效弧长/);
});

test('端柄打开时保留闭合段编辑点，闭合后穿过同一端点，正负距离循环',()=>{
  const vertices=[[0,-100],...arc,[100,-100]];
  const guide={curve:'cubic',endHandles:true,vertices};
  checkCubic(guide);
  assert.deepEqual(vertices.map((_,i)=>isHandle(guide,i)),[true,false,true,true,false,true]);
  const open=cubicGuide(guide,vertices);
  assert.equal(open.length,200);
  const loop=cubicGuide({...guide,closed:true},vertices);
  assert.equal(loop.length,400);
  assert.ok(norm(loop.sample(-100).point,[50,-75])<1e-8);
  assert.ok(norm(loop.sample(590).point,open.sample(190).point)<1e-8);
  assert.equal(loop.sample(400).angle,loop.sample(0).angle);
  assert.throws(()=>checkCubic({...guide,vertices:vertices.slice(0,-1)}),/三次/);
});

test('静止分段参数和等速弧长可以切换，兼容表保留分段时钟',()=>{
  const vertices=[[0,0],[0,0],[0,0],[100,0]];
  const guide={vertices,curve:'cubic',sampling:'setup',lengths:[120]};
  checkCubic(guide);
  assert.equal(cubicGuide(guide,vertices).sample(60).point[0],12.5);
  assert.ok(Math.abs(curve(vertices).sample(50).point[0]-50)<1e-8);
  const sampled=cubicGuide({...guide,sampling:'sampled'},vertices);
  assert.ok(Math.abs(sampled.sample(12.5).point[0]-12.5)<1e-8);
  assert.throws(()=>checkCubic({...guide,lengths:[-1]}),/正值/);
});
