import test from 'node:test';
import assert from 'node:assert/strict';
import {bridgeMaterial} from './exposure-bridge.mjs';

const grid={w:7,h:1,inside:new Uint8Array(7).fill(1)};
const missing=Uint8Array.of(0,0,0,1,1,0,0);
const material=Uint8Array.of(0,255,120,0,0,255,0);

test('a visible interruption and a one-sided tip give no continuation evidence',()=>{
  const covered=new Uint8Array(7).fill(255),result=bridgeMaterial(grid,missing,material,covered);
  assert.deepEqual([...result.mask],[0,0,0,1,1,0,0]);assert.equal(result.unsupported,0);
  covered[3]=0;
  assert.equal(bridgeMaterial(grid,missing,material,covered).unsupported,2);
  const tip=material.slice();tip[5]=0;
  assert.equal(bridgeMaterial(grid,missing,tip,new Uint8Array(7).fill(255)).unsupported,2);
});

test('transparent paint receives no double-painted edge, opaque paint can underlap',()=>{
  const covered=new Uint8Array(7).fill(255);
  assert.equal(bridgeMaterial(grid,missing,material,covered,false).mask[2],0);
  assert.equal(bridgeMaterial(grid,missing,material,covered,true).mask[2],1);
  covered[2]=0;
  assert.equal(bridgeMaterial(grid,missing,material,covered,true).mask[2],0);
});
