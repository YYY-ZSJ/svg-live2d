import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {flipArm} from './test_projection_scene.mjs';
import {modelingFixture} from './test_modeling_fixture.mjs';
import {sampleItems} from './ai-query.mjs';
import {runAI} from './ai-cli.mjs';
import {grip} from './example-grip.mjs';

test('分段读数与独立完整采样对齐。顺序、帧号、重复帧和横纵分量都保留',()=>{
  const model=modelingFixture(),before=structuredClone(model);
  const groups=[{times:[18,0,18],params:['bend'],x:['lower'],y:['lower'],angle:['lower','upper']},
    {times:[25,15],bones:['upper'],params:['turn']}];
  for(const space of ['world','solved']){
    const result=sampleItems(model,{groups,space,fps:10,digits:5});
    assert.equal(result.fps,10);
    assert.deepEqual(result.groups[0].columns,['frame','bend',space+'.lower.x',space+'.lower.y',space+'.lower.angle',space+'.upper.angle']);
    const round=n=>+n.toFixed(5),angle=m=>round(Math.atan2(m[1],m[0])*180/Math.PI);
    const full=sampleItems(model,{times:[1.8,0,1.8],params:['bend'],bones:['lower','upper'],space});
    assert.deepEqual(result.groups[0].rows,full.rows.map(([time,bend,lo,hi])=>[time*10,round(bend),round(lo[4]),round(lo[5]),angle(lo),angle(hi)]));
    const solo=sampleItems(model,{...groups[1],space,fps:10,digits:5});
    assert.deepEqual(result.groups[1],{columns:solo.columns,rows:solo.rows});
  }
  assert.deepEqual(model,before);
});

test('首尾差异按实际显示精度筛列，矩阵、角度、滑块与原始数字均可比',()=>{
  const model=modelingFixture();
  const a={times:[0,1.5],params:['bend'],x:['upper'],angle:['lower'],bones:['lower']};
  const diff=sampleItems(model,{...a,diff:true,digits:4});
  assert.deepEqual(diff.columns,['seconds','bend','world.lower','world.lower.angle']);
  assert.equal(diff.compared,4);
  assert.equal(diff.rows[1].at(-1),63);
  const close=sampleItems(model,{times:[0,.000001],params:['bend'],diff:true,digits:2});
  assert.deepEqual(close.rows,[[0],[.000001]]);
  const [a0,a1]=sampleItems(grip(),{groups:[{times:[0,0],sliders:['charge-up'],diff:true},{times:[0,1.6],sliders:['charge-up'],diff:true}]}).groups;
  assert.deepEqual(a0.columns,['seconds']);
  assert.equal(a0.compared,1);
  assert.equal(a0.sliderFields,undefined);
  assert.deepEqual(a1.sliderFields,['value','local','fraction','weight']);
  assert.deepEqual(a1.sliderClips,{'charge-up':'power-up'});
});

test('同一条指令共用时刻和列预算，非法组定位到具体组',()=>{
  const model=modelingFixture(),one={times:[0],x:['lower']};
  for(const group of [{...one,bad:2},{...one,angle:['moon']},{times:[1],x:'lower'},{...one,diff:true},{...one,diff:1},{...one,times:[.2]}])
    assert.throws(()=>sampleItems(model,{fps:24,groups:[one,group]}),{at:'sample.groups[1]'});
  for(const groups of [null,[],[one,{...one,times:Array(24).fill(0)}]])
    assert.throws(()=>sampleItems(model,{groups}));
  for(const fps of [0,false,241,NaN])assert.throws(()=>sampleItems(model,{...one,fps}),/fps/);
  assert.throws(()=>sampleItems(model,{...one,groups:[one]}));
  assert.throws(()=>sampleItems(model,{groups:[{times:[0],y:Array(17).fill('lower')}]}),/16/);
  assert.throws(()=>sampleItems(model,{groups:[{times:[0],sliders:['none']}]}),{at:'sample.groups[0]'});
});

test('骨 X 轴投影为零时方向未定义，解算空间仍可读',()=>{
  const model=flipArm(),query={times:[0,.75,1.5],angle:['axis']};
  const rows=sampleItems(model,query).rows;
  assert.equal(rows[0][1],0);
  assert.equal(rows[1][1],null);
  assert.equal(Math.abs(rows[2][1]),180);
  assert.equal(sampleItems(model,{...query,space:'solved'}).rows[1][1],0);
});

test('只要时间与关心的量即可定位小段表演，短帮助能直接执行',async()=>{
  const {hits,samples}=await runAI(['help','--find','分段读数+首尾差异']);
  assert.deepEqual(hits,{'分段读数':['find groups'],'首尾差异':['find groups']});
  const file=fileURLToPath(new URL('examples/ai-latch.svgrig.json',import.meta.url));
  const result=await runAI([file,'sample',JSON.stringify(samples['find groups'].example)]);
  assert.equal(result.groups.length,2);
  assert.equal(result.groups[0].compared,3);
});
