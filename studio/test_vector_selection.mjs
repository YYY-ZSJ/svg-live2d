import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {documentSession,svgXml} from './model.mjs';
import {blankProject} from './project-settings.mjs';
import {boxSelection} from './vector-selection.mjs';
import {layoutGeometry} from './vector-layout-geometry.mjs';

function fixture(){
  const m=blankProject('排版',200,120);
  m.source.svg.push(['defs',{id:'defs'},['path',{id:'prototype',d:'M0 0h8v12h-8Z'}]],
    ['g',{id:'scaled',transform:'translate(12 4) scale(2 1.5)'},['rect',{id:'a',x:'2',y:'4',width:'8',height:'12'}]],
    ['g',{id:'turned',transform:'translate(100 25) rotate(90)'},['path',{id:'b',d:'M0 0h18v12h-18Z'}]],
    ['circle',{id:'c',cx:'165',cy:'86',r:'5'}],['use',{id:'copy',href:'#prototype',x:'36',y:'72'}],
    ['path',{id:'curve',d:'M55 90Q60 60 75 90'}]);
  return documentSession(m);
}
const bounds=(s,id)=>layoutGeometry(s.model,s.index).entries.get(id).bounds;
const close=(a,b,eps=1e-8)=>{assert.equal(a.length,b.length);a.forEach((v,i)=>assert.ok(Math.abs(v-b[i])<=eps,v+' != '+b[i]));};
test('box selection uses geometric curve bounds, use instances and actual parent coordinates',()=>{
  const s=fixture();
  close(bounds(s,'a'),[16,10,32,28]);close(bounds(s,'b'),[88,25,100,43]);close(bounds(s,'curve'),[55,75,75,90],.003);
  assert.deepEqual(boxSelection(s.model,s.index,[103,47,12,4]),['a','b']);
  assert.deepEqual(boxSelection(s.model,s.index,[34,70,45,90]),['copy']);
  assert.deepEqual(boxSelection(s.model,s.index,[10,15,18,16],{mode:'intersects'}),['a']);
  assert.deepEqual(boxSelection(s.model,s.index,[44,60,74,72],{mode:'intersects'}),['copy']);
  assert.deepEqual(boxSelection(s.model,s.index,[50,60,75,72],{mode:'intersects'}),[]);
});
test('arbitrary roots align / move once across rotated and scaled ancestors; sources and history roundtrip',()=>{
  const s=fixture(),original=svgXml(s.model.source.svg),ids=['scaled','a','b','c'];
  s.dispatch({op:'selection.align',ids,edge:'left',relativeTo:'b'});
  close(bounds(s,'a'),[88,10,104,28]);close(bounds(s,'b'),[88,25,100,43]);close(bounds(s,'c'),[88,81,98,91]);
  assert.equal(s.index.get('a')[1].transform,undefined);
  s.dispatch({op:'selection.move',ids,dx:13.5,dy:-2});
  close(bounds(s,'a'),[101.5,8,117.5,26]);close(bounds(s,'b'),[101.5,23,113.5,41]);
  s.dispatch({op:'selection.align',ids,edge:'center-y',relativeTo:'page'});
  for(const id of ['a','b','c']){const b=bounds(s,id);assert.ok(Math.abs((b[1]+b[3])/2-60)<1e-10);}
  const final=svgXml(s.model.source.svg),reopened=documentSession(JSON.parse(JSON.stringify(s.model)));
  for(let i=0;i<3;i++)reopened.dispatch({op:'undo'});assert.equal(svgXml(reopened.model.source.svg),original);
  for(let i=0;i<3;i++)reopened.dispatch({op:'redo'});assert.equal(svgXml(reopened.model.source.svg),final);
});
test('equal gaps preserve extremes and a bad or singular selection rolls back without changing valid siblings',()=>{
  const s=fixture(),start=[bounds(s,'a'),bounds(s,'c')],cmd={op:'selection.distribute',ids:['c','a','b'],axis:'x'};
  s.dispatch(cmd);const b=bounds(s,'b');
  close(bounds(s,'a'),start[0]);close(bounds(s,'c'),start[1]);close([b[0]-start[0][2]],[start[1][0]-b[2]]);
  s.dispatch({op:'transform',id:'turned',value:'scale(0)'});
  const old=svgXml(s.model.source.svg),rev=s.model.revision;
  assert.throws(()=>s.dispatch({op:'selection.move',ids:['a','b'],dx:1,dy:5}),/退化/);
  assert.throws(()=>s.dispatch({...cmd,ids:['missing','a','b']}),/找不到/);
  assert.equal(s.model.revision,rev);assert.equal(svgXml(s.model.source.svg),old);
});

test('a key inside a selected group stays fixed and unrelated CSS geometry does not interfere',()=>{
  const s=fixture();s.dispatch({op:'create',tag:'style',id:'styles',text:'.special { transform:rotate(30deg) } #copy{ x:9px }'});
  s.dispatch({op:'create',tag:'rect',id:'extra',parent:'scaled',attrs:{x:'30',y:'32',width:'4',height:'4'}});
  const key=bounds(s,'a'),group=bounds(s,'scaled');
  s.dispatch({op:'selection.align',ids:['scaled','b'],edge:'right',relativeTo:'a'});
  close(bounds(s,'scaled'),group);close(bounds(s,'a'),key);close([bounds(s,'b')[2]],[key[2]]);
  assert.throws(()=>s.dispatch({op:'selection.align',ids:['copy','b'],edge:'left'}),/CSS/);
  s.dispatch({op:'selection.move',ids:['copy'],dx:5,dy:0});assert.equal(s.index.get('copy')[1].transform,'translate(5 0)');
});

test('editing the imported mouse eyelid, eye white and hair together captures legacy rest anchors once and restores the artwork',()=>{
  const m=JSON.parse(readFileSync(new URL('./examples/mouse-head.svgrig.json',import.meta.url),'utf8'));
  const s=documentSession(m),eye=m.rig.eyes[0],strand=m.rig.strands[0],ids=[eye.aperture,eye.members.upper[0],strand.target];
  const cmd={op:'selection.move',ids,dx:2.5,dy:-1.25},source=svgXml(m.source.svg);
  assert.ok(s.preview(cmd).model.rig.eyes[0].anchors);assert.equal(m.rig.eyes[0].anchors,undefined);
  s.dispatch(cmd);assert.ok(m.rig.eyes[0].anchors);assert.ok(m.rig.strands[0].anchors);
  const edits=m.history.entries.at(-1).deltas,registrations=edits.filter(d=>d.path?.at(-1)==='anchors');
  assert.equal(new Set(registrations.map(d=>JSON.stringify(d.path))).size,registrations.length);
  assert.equal(edits.filter(d=>d.key==='transform').length,3);
  const reopened=documentSession(JSON.parse(JSON.stringify(m)));
  reopened.dispatch({op:'undo'});assert.equal(svgXml(reopened.model.source.svg),source);
  assert.equal(reopened.model.rig.eyes[0].anchors,undefined);reopened.dispatch({op:'redo'});
  assert.deepEqual(reopened.model.rig.eyes[0].anchors,m.rig.eyes[0].anchors);
});
