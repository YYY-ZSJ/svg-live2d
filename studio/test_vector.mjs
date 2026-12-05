import test from 'node:test';
import assert from 'node:assert/strict';
import {pointsOf,editPath} from './path-data.mjs';
import {indexTree,svgXml,documentSession} from './model.mjs';
import {planVector} from './vector-commands.mjs';
import {parseTransform} from './vector-transform.mjs';

function fixture() {
  const svg=['svg',{id:'r',viewBox:'0 0 100 100'},
    ['style',{},'#leaf{stroke:#abc}.classed{fill:#f00 !important}'],
    ['g',{id:'g',transform:'translate(2 3)'},
      ['defs',{},['linearGradient',{id:'grad'},['stop',{offset:'0','stop-color':'#0f0'}]],['clipPath',{id:'clip'},['rect',{id:'clip-box',width:'50',height:'50'}]]],
      ['path',{id:'leaf',d:'M1 2C3 4 5 6 7 8',fill:'url(#grad)','clip-path':'url(#clip)',class:'classed'}],
      ['use',{id:'shadow',href:'#leaf'}]],
    ['g',{id:'other',transform:'scale(2)'}]];
  return {format:'svg-live2d.studio',version:1,source:{svg},view:[0,0,100,100],rig:{parameters:{},surfaces:[],eyes:[],strands:[],occlusion:[],physics:[]},pose:{},animation:{duration:1,tracks:{}},revision:0,history:{cursor:0,entries:[]}};
}

test('all SVG path command families, compact arc flags and original absolute indices',()=>{
  const d='M.5-.3l2-3h3v4q1 2 3 4t5 6c1 2 3 4 7 8s3 4 5 6a7 3 45 0110 4z m7 8H12V4L0 1';
  const pts=pointsOf(d);
  assert.deepEqual(pts.slice(0,2).map(p=>[p.x,p.y]),[[.5,-.3],[0,1]]);
  const implicit=pts.find(p=>p.cmd==='s'&&p.role==='c1');
  const change=editPath(d,{segment:implicit.segment,role:'c1',x:22,y:44});
  const altered=pointsOf(change);
  assert.deepEqual(altered.filter(p=>p.segment===implicit.segment && p.role==='c1').map(p=>[p.cmd,p.x,p.y]),[['c',22,44]]);
  const arc=altered.find(p=>p.cmd==='a');
  assert.match(editPath(change,{op:'arc',segment:arc.segment,rx:9,ry:1,rotation:15,large:1,sweep:0}),/a9 1 15 1 0 10 4/);
  const h=pts.find(p=>p.cmd==='h');
  const out=pointsOf(editPath(d,{segment:h.segment,role:'end',x:h.x,y:h.y+3}));
  assert.equal(out.find(p=>p.segment===h.segment).cmd,'l');
  for(const invalid of ['L0,1','M12', 'M1 2A-1 2 0 0 1 2 3','M1 2A1 2 0 3 1 2 3'])assert.throws(()=>pointsOf(invalid));
});

test('effective source edits cover direct, inline, author priority, and removal',()=>{
  const m=fixture(),ix=indexTree(m.source.svg),cmd={op:'style',id:'leaf',name:'fill',value:'#123456'};
  const style=planVector(m,ix,cmd)[0];
  assert.equal(style.key,'style');assert.equal(style.after,'fill:#123456 !important');
  const a=ix.get('leaf')[1];a.style='stroke:rgb(1,2,3);fill:blue;fill:green!important;--label:"a;b"';
  const changed=planVector(m,ix,cmd)[0];
  assert.match(changed.after,/--label:"a;b";fill:#123456 !important$/);assert.doesNotMatch(changed.after,/blue|green/);
  assert.equal(planVector(m,ix,{...cmd,value:null}).length,2);
  m.source.svg.splice(2,1);delete a.style;
  assert.equal(planVector(m,ix,cmd)[0].key,'fill');
});

test('project transactions copy IDs and resources, move across transforms, resolve anonymous stops and undo after reopening',()=>{
  const m=fixture(),s=documentSession(m),initial=svgXml(m.source.svg);
  s.dispatch({op:'duplicate',id:'g',newId:'copied'});
  assert.equal(s.index.get('leaf-copy')[1].fill,'url(#grad-copy)');
  assert.equal(s.index.get('leaf-copy')[1]['clip-path'],'url(#clip-copy)');
  assert.equal(s.index.get('shadow-copy')[1].href,'#leaf-copy');
  assert.match(m.source.svg[2][2],/#leaf-copy\{stroke:#abc\}/);
  s.dispatch({op:'reparent',id:'leaf-copy',parent:'other'});
  assert.deepEqual(parseTransform(s.index.get('leaf-copy')[1].transform),[.5,0,0,.5,1,1.5]);
  assert.throws(()=>s.dispatch({op:'delete',id:'leaf-copy'}));
  s.dispatch({op:'gradient-stop',id:'grad-copy',action:'set',index:0,color:'#123456',offset:.4});
  assert.equal(s.index.get('grad-copy')[2][1].offset,'0.4');
  const persisted=JSON.stringify(m), replay=documentSession(JSON.parse(persisted)), end=svgXml(replay.model.source.svg);
  for(let i=0;i<3;i++)replay.dispatch({op:'undo'});
  assert.equal(svgXml(replay.model.source.svg),initial);
  for(let i=0;i<3;i++)replay.dispatch({op:'redo'});
  assert.equal(svgXml(replay.model.source.svg),end);
});

test('create, reorder, group, transform and stylesheet use one reversible batch',()=>{
  const m=fixture(),s=documentSession(m),initial=svgXml(m.source.svg);
  s.dispatch({op:'batch',commands:[
    {op:'create',id:'c',tag:'circle',parent:'other',attrs:{r:'3'}},
    {op:'create',id:'q',tag:'rect',parent:'other',attrs:{width:'7',height:'5'}},
    {op:'reorder',id:'q',before:'c'},
    {op:'group',id:'set',members:['q','c']},
    {op:'transform',id:'set',value:'translate(2.5,3) rotate(20 4 2)'},
    {op:'stylesheet',sheetIndex:0,value:'.classed{fill:tomato}'}]});
  assert.deepEqual(s.index.get('set').slice(2).map(n=>n[1].id),['q','c']);
  s.dispatch({op:'undo'});assert.equal(svgXml(m.source.svg),initial);
});

test('grouping formatted SVG preserves inter-element whitespace without crossing other content',()=>{
  const m=fixture(),parent=m.source.svg.at(-1);
  parent.push(['rect',{id:'a'}],'\r\n  ',['circle',{id:'b'}],['ellipse',{id:'c'}],'\u00a0',['path',{id:'d',d:'M0 0'}]);
  const s=documentSession(m),source=svgXml(m.source.svg);
  assert.throws(()=>s.dispatch({op:'group',id:'outer',members:['a','c']}),/连续/);
  assert.throws(()=>s.dispatch({op:'group',id:'outer',members:['c','d']}),/连续/);
  s.dispatch({op:'group',id:'pair',members:['b','a']});
  assert.equal(s.index.get('pair')[3],'\r\n  ');
  const saved=documentSession(JSON.parse(JSON.stringify(m)));
  saved.dispatch({op:'undo'});assert.equal(svgXml(saved.model.source.svg),source);
  saved.dispatch({op:'redo'});saved.dispatch({op:'ungroup',id:'pair'});
  assert.equal(svgXml(saved.model.source.svg),source);
});
