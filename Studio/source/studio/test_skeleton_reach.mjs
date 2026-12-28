import test from 'node:test';
import assert from 'node:assert/strict';
import {at,rad} from './geometry.mjs';
import {makeSkeleton} from './skeleton.mjs';

const rack={id:'rack',x:23,y:-41,length:24,angle:27,scaleX:-1.27,scaleY:.72,shear:16};
const first={id:'arm',parent:'rack',x:17,y:23,length:36,angle:-32};
const last={id:'wrist',parent:'arm',x:36,y:0,angle:30,length:31};
const solve=(a,b,c)=>makeSkeleton({bones:[rack,a,b],constraints:c?[c]:[]})({});
const tip=(result,b)=>at(result.world.get(b.id),[b.length,0]);
const gap=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1]);
const ik=(target,bend,options)=>({type:'ik',id:'grab',bones:['arm','wrist'],target,bend,...options});
function covered(check){
  for(const inherit of ['normal','direction','directionUpright','worldStretch'])
    for(const [scaleX,scaleY] of [[2.1,.8],[-.46,1.8],[.85,-1.52],[-1.5,-.5]])
      for(const shear of [0,22,-58])for(const [x,y] of [[36,0],[28,-16],[0,32]])
        for(const bend of [-1,1])for(const sign of [-1,1]){
          check({...first,scaleX,scaleY,shear,inherit,directionOffset:13},{...last,x,y,scaleX:sign*1.12},bend);
        }
}

test('双骨沿指定弯向解非等比和剪切，偏心、垂直关节、正反镜像在可达域内均命中',()=>{
  let samples=0,worst=0;
  covered((a,b,bend)=>{
    for(let i=0;i<=18;i++){
      const angle=Math.atan2(b.y,b.x)*180/Math.PI+(b.scaleX<0?180:0)+bend*i*10;
      const target=tip(solve({...a,angle:i*17-113},{...b,angle}),b);
      const actual=solve(a,b,ik(target,bend)),err=gap(tip(actual,b),target);
      assert.ok(err<1e-7,JSON.stringify({err,a,b,bend,i}));
      const theta=rad(actual.local.get(b.id).angle);
      const cross=(b.x*Math.sin(theta)-b.y*Math.cos(theta))*b.scaleX;
      assert.ok(bend*cross>=-1e-7);
      samples++;worst=Math.max(worst,err);
    }
  });
  console.log({samples,worst});
});

test('超出椭圆可达域时停在该弯向的最远处，开启保面积拉伸后能命中',()=>{
  let cases=0,worst=0,areaError=0;
  covered((a,b,bend)=>{
    const origin=solve(a,b).world.get(a.id).slice(4),far=[origin[0]-830,origin[1]+1110];
    const extended=solve(a,b,ik(far,bend,{stretch:true,preserveVolume:true})),p=extended.local.get(a.id);
    const err=gap(tip(extended,b),far);
    assert.ok(err<1e-7,JSON.stringify({err,a,b,bend}));
    areaError=Math.max(areaError,Math.abs(p.scaleX*p.scaleY-a.scaleX*a.scaleY));
    const stop=solve(a,b,ik(far,bend)),soft=solve(a,b,ik(far,bend,{softness:17}));
    assert.ok(stop.errors.grab>1&&soft.errors.grab>=stop.errors.grab-1e-7);
    cases++;worst=Math.max(err,worst);
  });
  assert.ok(areaError<1e-9);
  console.log({cases,worst,areaError});
});

test('强烈纵向拉伸时，最大可达半径发生在中间角度',()=>{
  const a={...first,inherit:'translation',scaleX:.3,scaleY:2.3,shear:0};
  const b={...last,length:41},origin=solve(a,b).world.get(a.id).slice(4);
  const cos=a.scaleX**2*b.x/((a.scaleY**2-a.scaleX**2)*b.length);
  const maximum=Math.hypot(a.scaleX*(b.x+b.length*cos),a.scaleY*b.length*Math.sqrt(1-cos**2));
  for(const bend of [-1,1])for(const dy of [0,1e-7,20]){
    const out=solve(a,b,ik([origin[0],origin[1]+maximum+dy],bend));
    assert.ok(Math.abs(out.errors.grab-dy)<1e-7);
    assert.ok(Math.abs(gap(origin,tip(out,b))-maximum)<1e-7);
  }
});

test('穿过双解分界的连续拖动，肘部不会从折起瞬间跳到近似伸直',()=>{
  let frames=0,peak=0;
  for(const shear of [0,1,10,18,-18,52,-52])for(const bend of [-1,1]){
    const a={...first,inherit:'translation',scaleX:.3,scaleY:2.3,shear};
    const b={...last,length:41},[x,y]=solve(a,b).world.get(a.id).slice(4);
    const constraint=ik([x,y],bend),run=makeSkeleton({bones:[rack,a,b],constraints:[constraint]});
    let lastAngle;
    for(let i=0;i<=2000;i++){
      const angle=run({},null,{grab:{targetX:x+i/10}}).local.get('wrist').angle;
      if(i)peak=Math.max(peak,Math.abs(((angle-lastAngle+540)%360)-180));
      lastAngle=angle;frames++;
    }
  }
  assert.ok(peak>1&&peak<3,peak);
  console.log({frames,peak});
});

test('轴线模式先将腕关节对齐，软伸直在设定区间两端斜率连续',()=>{
  const a={...first,inherit:'translation',length:60},b={...last,length:40,x:60,y:5};
  const [x,y]=solve(a,b).world.get(a.id).slice(4);
  const radius=d=>gap([x,y],tip(solve(a,b,ik([x+d,y],-1,{solver:'axis',stretch:true,softness:20})),b));
  for(const [d,r] of [[70,70],[80,80],[90,88.75],[100,95],[110,98.75],[120,100],[135,100]])
    assert.ok(Math.abs(radius(d)-r)<1e-9);
  const dx=.0001;
  for(const [d,slope] of [[80,1],[120,0]]){
    assert.ok(Math.abs((radius(d+dx)-radius(d-dx))/(2*dx)-slope)<.00001);
  }
  for(const solver of ['joint','axis']){
    const m=solve({...a,scaleX:1.5},b,ik([x+100,y],1,{solver})).local.get(b.id);
    assert.equal(m.y,solver==='axis'?0:5);
  }
});
