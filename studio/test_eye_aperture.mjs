import test from 'node:test';
import assert from 'node:assert/strict';
import {apertureSamples,contourEdges,fitEye} from './eye-fit.mjs';
import {sampleTrack} from './value-curve.mjs';

test('原有动作时间手柄的二分次数、舍入和反向手柄极限不变',()=>{
  // Recorded on the original easing implementation, including the stationary tangent at 0.5.
  const times=[1/32768,.2,.49999999,.5,.7,.99999];
  for(const [curve,expected] of [
    [[0,.7,0,.2],[.062185668726181115,.4969047684200044,.6489132089613298,.6489132146473621,.7764537449521356,.9999920000755492]],
    [[1,2,0,-1],[.00006103476815024194,.38257449935544063,.5020357882314861,.5000031402450986,.44739527525816947,.9999800002472057]],
    [[.78,-1.3,.1,1.34],[-.00005086227665496053,-.2861863867779206,.5286956292474218,.5286956877086479,.9818591754994194,1.0000037777058965]],
    [[1,0,1,1],[3.104505952647477e-10,.014678371949574151,.11011841999262569,.11011842525369483,.25557857602287104,.998627523345515]],
  ])assert.deepEqual(times.map(t=>sampleTrack([[0,0,curve],[1,1]],t)),expected);
});

const live=d=>apertureSamples(d,.001,{steps:128,live:true});

test('动画眼白的二次与三次弧在正反方向及不等速手柄下取同一竖线',()=>{
  for(const d of [
    'M0 0Q6 -12 12 0C8 8 4 8 0 0Z',
    'M12 0Q6 -12 0 0C4 8 8 8 12 0Z',
  ]){
    const rows=live(d);
    assert.equal(rows.length,129);
    for(const [x,upper,lower] of rows){
      const y=x*(12-x)/6;
      assert.ok(Math.abs(lower-y)<1e-8&&Math.abs(upper+y)<1e-8);
    }
  }
  // x(u)=12u² distinguishes inversion from simply using x/span as the parameter.
  const rows=live('M0 0Q0 -12 12 0L0 0Z');
  for(const [x,y] of rows){
    const u=Math.sqrt(x/12);
    assert.ok(Math.abs(y+24*u*(1-u))<1e-8);
  }
});

test('折返曲线和椭圆弧保留折线退路，退化至零宽时不给上一帧的窗口',()=>{
  const s=live('M0 0C-3 -5 15 -5 12 0A6 3 0 0 1 0 0Z');
  assert.ok(s.length>100&&s.every(r=>r.every(Number.isFinite)));
  const [,upper,lower]=s[64];
  assert.ok(Math.abs(upper+3.75)<.002&&Math.abs(lower-3)<.002);
  assert.deepEqual(live('M0 0V10Z'),[]);
  assert.deepEqual(live('M0 0H10'),[]);
});

test('静态眼白仍严格要求单一开口，轮廓线段不附加求值信息',()=>{
  const d='M0 0Q6 -12 12 0Q6 12 0 0Z';
  const index=new Map([['eye',['path',{d}]]]);
  const fit=fitEye(index,{aperture:'eye'});
  assert.equal(fit.restUpper.length,25);
  assert.deepEqual(fit.restUpper[12],[5.999999999999999,-6]);
  assert.ok(contourEdges(d,.05).every(edge=>edge.length===2&&edge.every(p=>p.length===2)));
  assert.throws(()=>apertureSamples(d+d,.05),/单一横向开口/);
});
