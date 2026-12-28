import test from 'node:test';
import assert from 'node:assert/strict';
import {frameWindow} from './scene-ruler.mjs';

test('L09 · zoom on the requested frame and retain half-open bounds at both ends',()=>{
  const view=frameWindow();
  for(const n of [1,2,3,7,24,197,14200,302400]){
    view.reset(n);
    for(let level=0;level<24;level++){
      const u=level===1?1:(level*37%100)/100,f=view.at(u);
      view.zoom(.5,u);
      assert.equal(view.at(u),f);
      assert.equal(view.at(0),view.start);
      assert.equal(view.at(1),view.end-1);
      assert.equal(view.at(view.fraction(f)),f);
      assert.equal(view.contains(view.end),false);
      assert.ok(view.start>=0&&view.start<view.end&&view.end<=n);
    }
    assert.equal(view.span,1);
  }
});

test('L09 · manual pan, exact fit, and paging across cuts do not mutate the selection',()=>{
  const view=frameWindow(),range=Object.freeze([93,101]);
  view.reset(192);view.fit(range);
  assert.deepEqual([view.start,view.end],[93,101]);
  view.pan(-3);assert.equal(view.start,0);
  view.pan(300);assert.equal(view.end,192);
  view.follow(183);assert.equal(view.at(1),183);
  for(const f of [184,185,191,0,8,17,93,100,99,3]){
    view.follow(f);
    assert.ok(view.contains(f));assert.equal(view.span,8);
    assert.equal(view.at(view.fraction(f)),f);
  }
  view.zoom(100,.5);
  assert.deepEqual([view.start,view.end],[0,192]);
});
