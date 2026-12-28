import test from 'node:test';
import assert from 'node:assert/strict';
import {frameFiles,keyTime} from './spine-package.mjs';

const one={width:64,height:48,fps:24,frames:[{name:'frame-000001',time:0,duration:.25}]};

test('Spine 单帧片段保留时长、图集相对路径和完整画幅',()=>{
  const files=frameFiles(one);
  const data=JSON.parse(files['skeleton.json']);
  const track=data.animations.animation.slots.frames.attachment;
  assert.deepEqual(track,[{time:0,name:'frame-000001'},{time:.25,name:'frame-000001'}]);
  assert.equal(data.skeleton.images,'images/');
  assert.match(files['skeleton.atlas'],/^images\/frame-000001\.png\nsize: 64,48\n/);
  assert.equal(JSON.parse(files['manifest.json']).duration,.25);
});

test('Spine 单精度附件键在给定边界已生效',()=>{
  for(const t of [0,1/24,1/30,1/10,29.97,60+1/12]){
    const k=keyTime(t);
    assert.equal(Math.fround(k),k);
    assert.ok(k<=t&&t-k<=t*2**-23);
  }
});

test('Spine 拒绝重复附件、断开的时码与会合并的帧',()=>{
  const frames=[...one.frames,{time:.25,duration:.25,name:'frame-000002'}];
  const make=patch=>frameFiles({...one,frames:[frames[0],{...frames[1],...patch}]});
  assert.throws(()=>make({name:frames[0].name}),/重复/);
  assert.throws(()=>make({time:.3}),/不连续/);
  assert.throws(()=>make({duration:1e-12}),/结束时刻/);
});
