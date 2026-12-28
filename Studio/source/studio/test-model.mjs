import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {documentSession,pointsOf,sample,svgXml} from './model.mjs';
import {at,closedLidMatrix,strandMatrix,surfaceMatrix,unit} from './geometry.mjs';

const example=new URL('./examples/mouse-head.svgrig.json',import.meta.url);
const fresh=()=>documentSession(JSON.parse(fs.readFileSync(example,'utf8')));
const edit=JSON.parse(fs.readFileSync(new URL('./examples/ear-edit.json',import.meta.url),'utf8'));
test('batch rollback, revision and branching history',()=>{
  const s=fresh(),before=svgXml(s.model.source.svg);
  assert.throws(()=>s.dispatch({op:'batch',commands:[edit.commands[0],{op:'point',id:'missing'}]}));
  assert.equal(s.model.revision,0);assert.equal(svgXml(s.model.source.svg),before);
  s.dispatch(edit);const changed=svgXml(s.model.source.svg);assert.notEqual(before,changed);
  s.dispatch({op:'undo'});assert.equal(svgXml(s.model.source.svg),before);
  s.dispatch({op:'redo'});assert.equal(svgXml(s.model.source.svg),changed);
  assert.throws(()=>s.dispatch({...edit,expectRevision:0}));
  s.dispatch({op:'undo'});s.dispatch({op:'pose',values:{blink:1}});
  assert.throws(()=>s.dispatch({op:'redo'}));assert.throws(()=>s.dispatch({op:'pose',values:{yaw:800}}));
});
test('absolute Bezier handles and compact number separators remain editable',()=>{
  const s=fresh(),id=s.model.inspection.selected,attrs=s.index.get(id)[1];
  attrs.d='M1-2C3-4 5e-2 6 7 8z';
  assert.equal(pointsOf(attrs.d)[2].x,.05);
  s.dispatch({op:'point',id,index:1,x:12,y:13});
  assert.deepEqual(pointsOf(attrs.d).map(p=>[p.x,p.y]),[[1,-2],[12,13],[.05,6],[7,8]]);
});
test('local-keyforms, root cross-section and rest projection',()=>{
  const {model:m}=fresh(),r=m.rig;
  for(const s of r.surfaces)assert.deepEqual(surfaceMatrix(r.projection,s,m.pose),unit);
  for(const eye of r.eyes)for(const [x,y,target] of eye.closedAnchors)assert.ok(Math.abs(at(closedLidMatrix(eye.closedAnchors),[x,y])[1]-target)<1e-8);
  for(const s of r.strands) {
    const t=strandMatrix(s,16,-10),[x,y]=s.root,px=x-(s.tip[1]-y)*.04,py=y+(s.tip[0]-x)*.04;
    assert.ok(Math.hypot(...at(t,[px,py]).map((v,i)=>v-[px,py][i]))<1e-8);
  }
  assert.deepEqual(sample(m,0),sample(m,m.animation.duration));
});
test('authoring surfaces and keyframes persists in the same reversible transaction',()=>{
  const s=fresh(),m=s.model,initial=m.rig.surfaces[0].depth,keys=structuredClone(m.animation.tracks.yaw);
  s.dispatch({op:'batch',commands:[{op:'surface-depth',id:'face',value:38},{op:'track',name:'yaw',keys:[[0,0],[2,9],[5,0]]}]});
  assert.equal(sample(m,2).yaw,9);
  s.dispatch({op:'undo'});assert.equal(m.rig.surfaces[0].depth,initial);assert.deepEqual(m.animation.tracks.yaw,keys);
});
