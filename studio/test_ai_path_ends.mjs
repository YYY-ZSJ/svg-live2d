import test from 'node:test';
import assert from 'node:assert/strict';
import {findItems} from './ai-query.mjs';
import {modelingFixture} from './test_modeling_fixture.mjs';

function fixture(d,transform=''){
  const model=modelingFixture();
  model.source.svg.push(['g',{id:'coat',transform},['path',{id:'thread',d}]]);
  return model;
}
const lookup=(model,ends=true)=>findItems(model,{ids:['thread'],ends}).items[0];

test('开放端点区分原画和 path 局部坐标，角度向外，普通 find 不增回执',()=>{
  const model=fixture('M1 2 L5 2','translate(40 10) rotate(90) scale(2 3)');
  const local=lookup(model,'local'),world=lookup(model);
  assert.deepEqual(local.ends,[[0,[0,1,2,180],[1,5,2,0]]]);
  assert.deepEqual(world.ends,[[0,[0,34,12,270],[1,34,20,90]]]);
  assert.equal(lookup(model,false).ends,undefined);
  const {cols,rows,missing}=findItems(model,{ids:['coat','thread','unknown'],detail:'table',ends:true});
  assert.deepEqual(rows[1][cols.indexOf('ends')],world.ends);
  assert.match(rows[0][cols.indexOf('endError')],/path/);
  assert.deepEqual(missing,['unknown']);
});

test('连续 M、闭合、Z 后直接续画、零长度和贝塞尔重合柄',()=>{
  const model=fixture('M1 1M0 0L4 4Zl2 0M8 9h0C8 9 8 9 8 14v0m3 3l0 0');
  assert.deepEqual(lookup(model).ends,[
    [2,[3,0,0,180],[4,2,0,0]],
    [3,[5,8,9,270],[8,8,14,90]],
    [4,[9,11,17,null],[10,11,17,null]]
  ]);
  for(const d of ['','M1 1M2 2','M0 0 L10 10 Z'])assert.deepEqual(lookup(fixture(d)).ends,[]);
});

test('椭圆弧端点沿曲线切线，零半径退化为线段，镜像和斜切用变换后的方向',()=>{
  const model=fixture('M10 0A10 5 0 0 1 0 5L-2 5M0 0A0 10 0 0 1 2 0','scale(-1 1) skewX(45)');
  assert.deepEqual(lookup(model).ends,[
    [0,[0,-10,0,315],[2,-3,5,0]],
    [1,[3,0,0,0],[4,-2,0,180]]
  ]);
  assert.deepEqual(lookup(fixture('M0 5A10 5 0 0 0 10 0')).ends,[[0,[0,0,5,180],[1,10,0,270]]]);
});

test('复合路径按开放轮廓翻页。样式控制、隐藏与输入错误有明确回执',()=>{
  const model=fixture('M0 0L1 0'.repeat(5));
  assert.equal(lookup(model).nextEnd,4);
  assert.deepEqual(lookup(model,{cursor:4}).ends,[[4,[8,0,0,180],[9,1,0,0]]]);
  model.source.svg.at(-1)[1].style='transform: scale(2)';
  assert.ok(lookup(model).endError);
  assert.equal(lookup(model,'local').ends.length,4);
  model.source.svg.at(-1)[1].display='none';
  assert.match(lookup(model).endError,/隐藏/);
  assert.throws(()=>findItems(model,{ends:true}),/ids/);
  for(const option of [null,'screen',{cursor:-1},{space:'world'},{unexpected:2}])
    assert.throws(()=>lookup(model,option),/ends/);
});
