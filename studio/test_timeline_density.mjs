import test from 'node:test';
import assert from 'node:assert/strict';
import {adjacentKey} from './timeline-sheet-keys.mjs';
import {nearestDot} from './timeline-density.mjs';
import {frameNumber} from './timeline-timing.mjs';
import {timeAxis} from './timeline-plot.mjs';

test('前后键先到当前位置，第二次贴近原有亚帧，首尾不环回',()=>{
  const row={id:'param:yaw',type:'param',keys:[[0,1],[.0147,2],[.0151,3],[1,1]]};
  const s={time:.0147,focus:{row}};
  s.active=adjacentKey(s,1);
  assert.deepEqual(s.active,{time:.0147,row:row.id});
  assert.equal(adjacentKey(s,1).time,.0151);
  assert.equal(adjacentKey(s,-1).time,0);
  s.time=.8;
  assert.equal(adjacentKey(s,-1).time,.0151);
  assert.equal(adjacentKey(s,1).time,1);
  s.active=adjacentKey(s,1);s.time=1;
  assert.equal(adjacentKey(s,1),undefined);
  assert.equal(adjacentKey({time:0},1),undefined);
});

test('逐键定位同刻事件依次经过各自 ID',()=>{
  const row={id:'events',type:'events',keys:[{time:1,id:'a'},{time:1,id:'b'},{time:2,id:'c'}]};
  const s={focus:{row},time:1};
  assert.equal(adjacentKey(s,-1).event,'b');
  s.active=adjacentKey(s,1);
  assert.equal(s.active.event,'a');
  s.active=adjacentKey(s,1);
  assert.equal(s.active.event,'b');
  assert.equal(adjacentKey(s,-1).event,'a');
  assert.equal(adjacentKey(s,1).event,'c');
});

test('紧密点选优先距离，其次图层顺序。普通标记和空白不抢点击',()=>{
  const points=[{x:1,y:1},{x:2,y:1,dot:true},{x:1,y:2,dot:true}];
  assert.equal(nearestDot(points,{x:1,y:1}),points[2]);
  assert.equal(nearestDot(points,{x:1.6,y:.9}),points[1]);
  assert.equal(nearestDot(points,{x:2,y:9}),undefined);
  assert.equal(nearestDot(points.slice(0,1),{x:1,y:1}),undefined);
});

test('逐帧放大后点击的时钟往返保留小数时刻',()=>{
  assert.equal(frameNumber(300.0387,30),9001.161);
  assert.equal(frameNumber(7/29,24),7/29*24);
  const clock=timeAxis(600.1079,259270,24);
  for(const t of [0,.001,3.23,258.8534,600,600.1079])assert.ok(Math.abs(clock.time(clock.x(t))-t)<1e-10);
});
