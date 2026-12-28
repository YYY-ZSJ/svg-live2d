import assert from 'node:assert/strict';
import test from 'node:test';
import {materialOverlap} from './material-overlap.mjs';
import {regularCage} from './keyforms.mjs';
import {at} from './geometry.mjs';
import {transferMap} from './material-transfer.mjs';

const quad={vertices:[[0,0],[10,0],[10,10],[0,10]],triangles:[[0,1,2],[0,2,3]]};
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' ≠ '+b);

test('A06 · 旧顶点全部重合仍能识别对角线交点的误差',()=>{
  const pose=[[0,0],[10,0],[10,18],[0,10]];
  const flip={...quad,triangles:[[0,1,3],[1,2,3]]};
  assert.deepEqual(transferMap(flip,quad.vertices).vectors(pose),pose);
  const overlay=materialOverlap(quad,flip),peak=overlay.compare(pose,pose);
  near(overlay.shared,100);near(peak.distance,4);
  assert.deepEqual(peak.rest,[5,5]);assert.deepEqual(peak.from,[5,9]);assert.deepEqual(peak.to,[5,5]);
});

test('A06 · 非同构网格在同一个斜切镜像中偏差为零，越出部分不投射',()=>{
  const warp=m=>m.vertices.map(p=>at([-.8,.3,.25,1.6,310,125],p));
  for(const n of [1,3,8,17,32]){
    const a=regularCage(-10,0,80,95,n,13),b=regularCage(10,10,100,100,19,n);
    const overlay=materialOverlap(a,b);
    near(overlay.shared,60*85);near(overlay.oldArea,80*95);near(overlay.newArea,10000);
    near(overlay.compare(warp(a),warp(b)).distance,0);
  }
  const far=materialOverlap(quad,regularCage(10,0,20,10,2,1));
  near(far.shared,0);assert.equal(far.compare([],[]),null);
});
