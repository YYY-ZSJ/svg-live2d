import test from 'node:test';
import assert from 'node:assert/strict';
import {blankProject} from './project-settings.mjs';
import {documentSession,svgXml} from './model.mjs';
import {pathSegments} from './path-data.mjs';
import {editTopology,segmentPoint} from './path-topology.mjs';
import {openEndpoints,separateSourceContour} from './path-subpaths.mjs';

const source='m5 6 c7 -5 10 8 18 9 s12 4 16 10 q-4 7 9 9 t6 9 a17 12 33 0 0 18 -5 M110 13 q3 9 11 4 t16 6 M160 6 v14';

test('separating one moveto preserves authored tokens and subsequent relative and implicit coordinates',()=>{
  const prefix='  M 4,7 l 5,2  ',selected='m 3,1 6,0 h8  ',adjacent='m-2,9 4,2z  ',suffix='m 0.50,3 C2 3,5 7,11 9 ';
  const d=prefix+selected+adjacent+suffix;
  const coords=s=>pathSegments(s).map(v=>v.end);
  const original=coords(d);
  for(const [i,from,to] of [[0,0,2],[1,2,5],[2,5,8],[3,8,10]]){
    const cut=separateSourceContour(d,i);
    assert.deepEqual(coords(cut.selected),original.slice(from,to));
    assert.deepEqual(coords(cut.remaining),[...original.slice(0,from),...original.slice(to)]);
    if(i===1){assert.ok(cut.remaining.startsWith(prefix));assert.ok(cut.remaining.endsWith(suffix));}
  }
  assert.equal(separateSourceContour(prefix,0).remaining,'');
});

test('重写相对 m 时隔开紧随其后的隐式小数坐标，原有分隔符保持不变',()=>{
  for(const gap of ['',' ',',','\n']){
    const d='M5.5 9.5h2v3z m.5.5'+gap+'.5.5 2 0Z';
    const piece=separateSourceContour(d,1).selected;
    assert.equal(piece,'m6 10'+(gap||' ')+'.5.5 2 0Z');
    assert.equal(separateSourceContour(d,0).remaining,piece);
    assert.deepEqual(pathSegments(piece).map(s=>s.end),[[6,10],[6.5,10.5],[8.5,10.5],[6,10]]);
  }
});
const close=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])<1e-7;
function sameEdge(before,after,reverse=false){
  for(let j=0;j<=32;j++)assert.ok(close(segmentPoint(before,j/32),segmentPoint(after,reverse?1-j/32:j/32)));
}

test('all four start/end directions preserve every original cubic, smooth, quadratic and rotated arc',()=>{
  const old=pathSegments(source);
  for(const first of [0,5])for(const second of [6,8]){
    const after=pathSegments(editTopology(source,{op:'path.join',segment:first,otherSegment:second}));
    assert.equal(after.filter(e=>e.type==='M').length,2);
    for(let i=1;i<=5;i++)sameEdge(old[i],after[first===0?6-i:i],first===0);
    for(let i=7;i<=8;i++)sameEdge(old[i],after[second===8?15-i:i],second===8);
    sameEdge(old[10],after.at(-1));assert.equal(after[6].type,'L');
    assert.deepEqual(after[6].from,old[first].end);assert.deepEqual(after[6].end,old[second].end);
  }
});

test('break then join coincident ends adds no bridge, detects invalid pairs and restores source via undo after reopen',()=>{
  const m=blankProject('曲线接合',200,80);m.source.svg.push(['path',{id:'hair',d:source}]);const s=documentSession(m);
  const original=svgXml(m.source.svg);s.dispatch({op:'path.break',id:'hair',segment:2});
  const open=pathSegments(s.index.get('hair')[1].d);assert.deepEqual(open[2].end,open[3].end);
  const before=pathSegments(source);for(let i=1;i<before.length;i++)if(before[i].type!=='M')sameEdge(before[i],open[i>2?i+1:i]);
  assert.throws(()=>s.dispatch({op:'path.join',id:'hair',segment:2,otherSegment:4}),/开放子路径端点/);
  s.dispatch({op:'path.join',id:'hair',segment:2,otherSegment:3});
  const after=pathSegments(s.index.get('hair')[1].d);assert.equal(after.length,before.length);
  before.forEach((e,i)=>{if(e.type!=='M')sameEdge(e,after[i]);});
  const again=documentSession(JSON.parse(JSON.stringify(m)));
  again.dispatch({op:'undo'});again.dispatch({op:'undo'});assert.equal(svgXml(again.model.source.svg),original);
  again.dispatch({op:'redo'});again.dispatch({op:'redo'});assert.deepEqual(pathSegments(again.index.get('hair')[1].d),after);
});

test('opening a closed contour at any node keeps the closing edge and following implicit subpath in place',()=>{
  for(const original of ['m2 3 c5 7 8 9 10 3 l4 -1z l20 15 h4','m2 3 c5 7 8 9 10 3 L2 3 z l20 15 h4']){
    const before=pathSegments(original);
    assert.deepEqual(openEndpoints(before).map(e=>e.segment),[3,5]);
    for(const i of [0,1,2,3]){
      const segs=pathSegments(editTopology(original,{op:'path.break',segment:i}));
      assert.equal(segs.filter(e=>e.type==='M').length,2);
      assert.deepEqual(segs[0].end,before[i].end);
      assert.deepEqual(segs.at(-4).end,before[i].end);
      const edges=before.slice(1,3);if(!close(before[3].from,before[3].end))edges.push(before[3]);
      const cut=i===3?0:i%edges.length;
      for(const [j,e] of [...edges.slice(cut),...edges.slice(0,cut)].entries())sameEdge(e,segs[j+1]);
      sameEdge(before[4],segs.at(-2));sameEdge(before[5],segs.at(-1));
    }
    const joined=pathSegments(editTopology(original,{op:'path.join',segment:3,otherSegment:5}));
    assert.equal(joined.filter(e=>e.type==='Z').length,2);
    assert.throws(()=>editTopology(original,{op:'path.break',segment:5}),/开放端点/);
  }
});
