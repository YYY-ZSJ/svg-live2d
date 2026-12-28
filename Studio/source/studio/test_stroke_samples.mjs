import test from 'node:test';
import assert from 'node:assert/strict';
import {pathSegments} from './path-data.mjs';
import {flatten} from './source-stroke.mjs';
import {nativeStrokeSampling} from './source-stroke-record.mjs';

const svg={getScreenCTM:()=>({a:1,b:0,c:0,d:1,e:0,f:0})};

test('a single closed contour includes the implicit edge, relative turns and coincident vertices',()=>{
  const data='m1 1 h2 v0 v2 h-2 z';
  const {length,points}=flatten(svg,svg,pathSegments(data),{step:2});
  assert.equal(length,8);
  assert.deepEqual(points,[[1,1],[2,1],[3,1],[3,2],[3,3],[2,3],[1,3],[1,2],[1,1]]);
  assert.deepEqual(flatten(svg,svg,pathSegments('M1 2L1 2'),{step:1}),{length:0,points:[[1,2],[1,2]]});
});

test('a long skewed line uses local arc distance and retains the screen spacing limit',()=>{
  const n=16000,steps=new Array(n).fill(' l.003 .004').join('');
  const node={getScreenCTM:()=>({a:-2,b:1,c:1,d:3,e:8,f:-2})};
  const result=flatten(svg,node,pathSegments('M0 0'+steps),{step:1});
  assert.ok(Math.abs(result.length-80)<1e-9);
  let worst=0;
  for(const [i,[x,y]] of result.points.entries()){
    const t=i/(result.points.length-1);
    worst=Math.max(worst,Math.hypot(x-(8-32*t),y-(-2+240*t)));
    if(i){
      const [u,v]=result.points[i-1];
      assert.ok(Math.hypot(x-u,y-v)<=nativeStrokeSampling.sampleSpacingPx+1e-10);
    }
  }
  assert.ok(worst<1e-8);
  assert.throws(()=>flatten(svg,svg,pathSegments('M0 0H30000'),{step:1}),/笔触过长/);
});

test('curves and arcs keep the native evaluator',()=>{
  for(const d of ['M0 0 Q1 1 2 0','M0 0 A2 2 0 0 1 2 0','M0 0 C1 2 2 1 2 0']){
    let count=0;
    const native={setAttribute(){},getTotalLength:()=>2,getPointAtLength:x=>{count++;return {x,y:1};}};
    const doc={...svg,ownerDocument:{createElementNS:()=>native}};
    const {points}=flatten(doc,svg,pathSegments(d),{step:1});
    assert.equal(count,5);
    assert.deepEqual(points[2],[1,1]);
  }
});
