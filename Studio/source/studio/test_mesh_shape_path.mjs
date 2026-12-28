import test from 'node:test';
import assert from 'node:assert/strict';
import {shapePath} from './mesh-shape-path.mjs';
import {pathSegments} from './path-data.mjs';
import {segmentPoint} from './path-topology.mjs';
import {drawMaterialPath,materialPathCompiler} from './mesh-bezier.mjs';
import {unit} from './geometry.mjs';

const compile=materialPathCompiler({vertices:[[-30,-30],[30,-30],[30,30],[-30,30]],triangles:[[0,1,2],[0,2,3]]});
function contour(tag,a){
  const d=shapePath(tag,a);
  assert.equal(drawMaterialPath(compile(d),[unit,unit]),d);
  return pathSegments(d);
}

test('圆和椭圆的十六段三次曲线在单位空间径向误差小于 6.7e-8',()=>{
  for(const [tag,a,rx,ry] of [['circle',{r:'3.2px'},3.2,3.2],['ellipse',{rx:15,ry:.3},15,.3]]){
    const segments=contour(tag,{cx:-1.5,cy:3,...a});
    assert.equal(segments.length,18);
    assert.deepEqual(segments[0].end,segments.at(-2).end);
    for(const s of segments.slice(1,-1)){
      assert.equal(s.type,'C');
      for(let i=0;i<=256;i++){
        const [x,y]=segmentPoint(s,i/256);
        assert.ok(Math.abs(Math.hypot((x+1.5)/rx,(y-3)/ry)-1)<6.7e-8);
      }
    }
  }
});

test('矩形圆角缺省、钳制、尖角和多边形隐式闭合',()=>{
  const box={width:14,height:10};
  assert.deepEqual(contour('rect',box).map(s=>s.end),[[0,0],[14,0],[14,10],[0,10],[0,0]]);
  assert.equal(shapePath('rect',{...box,rx:0,ry:4}),shapePath('rect',box));
  assert.equal(shapePath('rect',{...box,rx:6}),shapePath('rect',{...box,rx:6,ry:5}));
  assert.equal(shapePath('rect',{...box,ry:20}),shapePath('ellipse',{cx:7,cy:5,rx:7,ry:5}));
  assert.equal(contour('rect',{...box,ry:3}).filter(s=>s.type==='C').length,16);
  for(const tag of ['polygon','polyline']){
    const s=contour(tag,{points:'0,0 1.5e1 3 14,12'});
    assert.deepEqual(s.map(q=>q.end),[[0,0],[15,3],[14,12],[0,0]]);
  }
});

test('无法保证等价的单位、退化或非法几何拒绝转换',()=>{
  for(const [tag,a] of [['rect',{width:'50%',height:8}],['rect',{width:4,height:0}],
    ['ellipse',{}],['ellipse',{rx:5,ry:0}],['ellipse',{rx:'auto',ry:1}],['circle',{r:-1}],['polygon',{points:'0 0,2 3,4'}],
    ['polygon',{points:'0,1L2 2 3 4'}],['polyline',{points:'1 2 3 4'}]])assert.throws(()=>shapePath(tag,a));
});

test('只给一个半径的椭圆沿用另一轴的精确半径，不覆盖显式零值',()=>{
  const circle=shapePath('circle',{r:10});
  assert.equal(shapePath('ellipse',{rx:10}),circle);
  assert.equal(shapePath('ellipse',{ry:'10px'}),circle);
});
