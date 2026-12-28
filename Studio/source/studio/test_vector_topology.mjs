import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {documentSession,svgXml} from './model.mjs';
import {pathSegments} from './path-data.mjs';
import {editTopology,segmentPoint} from './path-topology.mjs';
import {topologyRebinds} from './vector-topology-binding.mjs';
import {resolveRest,sourceSpaces} from './binding-anchors.mjs';

function point(s,t){
  if(s.type==='A')return segmentPoint(s,t);
  const u=1-t,p=s.c1?[s.from,s.c1,s.c2,s.end]:s.q?[s.from,s.q,s.end]:[s.from,s.end];
  const weights=s.c1?[u**3,3*u*u*t,3*u*t*t,t**3]:s.q?[u*u,2*u*t,t*t]:[u,t];
  return [0,1].map(k=>p.reduce((sum,v,i)=>sum+v[k]*weights[i],0));
}
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const sameCurve=(a,b)=>{for(let j=0;j<=32;j++)assert.ok(distance(point(a,j/32),point(b,j/32))<1e-7);};

test('split every line, quadratic, cubic, smooth reflection, ellipse and closing segment without disturbing adjacent curves',()=>{
  const source='m3 4h17v16l5 -4q6 15 18 8t16 -6c5 -2 9 12 15 7s11 -4 18 6a23 12 27 1 0 32 17z M120 20 l2 5';
  const before=pathSegments(source);let maxError=0;
  for(let i=1;i<before.length;i++){
    const s=before[i];if(s.type==='M')continue;
    for(const t of [.17,.5,.81]){
      const segs=pathSegments(editTopology(source,{op:'path.split',segment:i,t}));
      assert.equal(segs.length,before.length+1);
      for(let j=0;j<=80;j++){
        const f=j/80,first=f<=t,next=first?segs[i]:segs[i+1];
        maxError=Math.max(maxError,distance(point(s,f),point(next,first?f/t:(f-t)/(1-t))));
      }
      for(let j=1;j<before.length;j++)if(j!==i&&before[j].type!=='M')sameCurve(before[j],segs[j<i?j:j+1]);
    }
  }
  assert.ok(maxError<1e-7,'max '+maxError);console.log('分段最大坐标误差',maxError);
});
test('opening or deleting the first node of a closed subpath preserves a following implicit subpath in root coordinates',()=>{
  const d='m4 6 q9 18 20 1 t20 0 z l9 7 h11';
  const old=pathSegments(d),opened=pathSegments(editTopology(d,{op:'path.open',segment:1}));
  assert.equal(opened[3].type,'M');sameCurve(old[4],opened[4]);sameCurve(old[5],opened[5]);
  const removed=pathSegments(editTopology(d,{op:'path.deleteNode',segment:0}));
  assert.deepEqual(removed[0].end,old[1].end);assert.equal(removed[1].type,'Q');assert.deepEqual(removed[1].q,old[2].q);
  sameCurve(old[4],removed.at(-2));sameCurve(old[5],removed.at(-1));
  const closed=pathSegments(editTopology('m1 1 l3 7 m28 21 l2 4',{op:'path.close',segment:1}));
  assert.equal(closed[2].type,'Z');assert.deepEqual(closed[3].end,[32,29]);
  assert.throws(()=>editTopology('M0 0L1 1',{op:'path.deleteNode',segment:0}),/至少保留/);
  assert.throws(()=>editTopology('M0 0A2 2 0 0 1 0 0',{op:'path.split',segment:1,t:.5}),/端点重合/);
  assert.throws(()=>editTopology(d,{op:'path.split',segment:2,t:0}),/介于/);
});
test('mouse eye-white changed topology requires local rebind; combined edit and original rest data survive reopening and undo',()=>{
  const old=JSON.parse(readFileSync(new URL('./examples/mouse-head.svgrig.json',import.meta.url),'utf8')),s=documentSession(old);
  const eye=s.model.rig.eyes[0],id=eye.aperture,node=s.index.get(id),original=svgXml(old.source.svg),rev=old.revision;
  const cmd={op:'path.split',id,segment:pathSegments(node[1].d).findIndex(seg=>seg.type!=='M'),t:.35};
  assert.throws(()=>s.dispatch(cmd),/binding.rebind/);assert.equal(old.revision,rev);assert.equal(svgXml(old.source.svg),original);
  const rebinds=topologyRebinds(old,s.index,id);assert.equal(rebinds.length,1);
  s.dispatch({op:'batch',commands:[cmd,...rebinds]});
  const end=svgXml(old.source.svg),now=resolveRest('eye',old.rig.eyes[0],s.index,sourceSpaces(old.source.svg));
  for(const k of ['restUpper','closedAnchors'])assert.deepEqual(now[k],rebinds[0].rest[k]);
  const reopened=documentSession(JSON.parse(JSON.stringify(old)));
  reopened.dispatch({op:'undo'});assert.equal(svgXml(reopened.model.source.svg),original);assert.equal(reopened.model.rig.eyes[0].anchors,undefined);
  reopened.dispatch({op:'redo'});assert.equal(svgXml(reopened.model.source.svg),end);assert.deepEqual(reopened.model.rig.eyes[0].anchors,old.rig.eyes[0].anchors);
});
