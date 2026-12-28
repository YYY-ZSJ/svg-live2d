import assert from 'node:assert/strict';
import test from 'node:test';
import {at} from './geometry.mjs';
import {sourceSpaces} from './binding-anchors.mjs';
import {sourceDiff} from './source-reimport.mjs';
import {documentSession,indexTree} from './model.mjs';
import {seamFixture} from './test_modeling_seam_fixture.mjs';

test('换稿 · 父组改名、斜切和负缩放后，分别保住材料坐标、新绘片和指定旧层',()=>{
  const m=seamFixture(),s=documentSession(m),base=structuredClone(m);
  const svg=structuredClone(m.source.svg),incoming=indexTree(svg),parent=incoming.get('upper-frame');
  parent[1].id='coat';parent[1].transform='translate(84 32) rotate(19) skewX(12) scale(-1 .9)';
  const piping=incoming.get('piping')[1];
  incoming.get('bodice').push(['title',{id:'label'},'上衣']);
  piping.stroke='#ff8';piping.transform='translate(-2 4)';
  incoming.get('collar')[1].fill='#000';
  const cmd={op:'source.reimport',svg,remap:{coat:'upper-frame'},skip:['collar']};
  const issue=sourceDiff(m,cmd).conflicts.find(c=>c.id==='bodice');
  assert.match(issue.reason,/keepSpace/);
  assert.throws(()=>s.dispatch(cmd),/bodice/);
  const before=sourceSpaces(m.source.svg),drawn=sourceSpaces(svg);
  const updated={...cmd,keepSpace:['bodice']};
  s.dispatch(updated);
  const final=sourceSpaces(m.source.svg);
  for(const [id,expected] of [['bodice',before],['collar',before],['piping',drawn],['linen',drawn]]){
    for(const p of [[0,0],[-22,7],[36,1]]){
      const [x,y]=at(final.get(id).local,p),[u,v]=at(expected.get(id).local,p);
      assert.ok(Math.hypot(x-u,y-v)<1e-10,id);
    }
  }
  assert.equal(s.index.get('piping')[1].stroke,'#ff8');
  assert.deepEqual(s.index.get('label'),['title',{id:'label'},'上衣']);
  assert.deepEqual(s.index.get('collar'),indexTree(base.source.svg).get('collar'));
  assert.deepEqual(m.rig,base.rig);
  assert.deepEqual(m.animation,base.animation);
  const current=structuredClone(m.source);
  const reopened=documentSession(JSON.parse(JSON.stringify(m)));
  reopened.dispatch({op:'undo'});assert.deepEqual(reopened.model.source,base.source);
  reopened.dispatch({op:'redo'});assert.deepEqual(reopened.model.source,current);
});

test('换稿 · 同一原画矩阵舍入无冲突，远端偏离或父层更换给出明确选择',()=>{
  const m=seamFixture(),svg=structuredClone(m.source.svg),index=indexTree(svg);
  const group=index.get('upper-frame'),body=index.get('bodice');
  group[1].transform+=' rotate(17)';body[1].transform='rotate(-17)';
  assert.deepEqual(sourceDiff(m,{svg}).conflicts,[]);
  body[1].transform+=' scale(1.0000001)';
  assert.match(sourceDiff(m,{svg}).conflicts[0].reason,/keepSpace/);
  assert.deepEqual(sourceDiff(m,{svg,accept:['bodice']}).conflicts,[]);
  group[2]=['g',{id:'raised',transform:'translate(8 2)'},body];
  assert.match(sourceDiff(m,{svg}).conflicts[0].reason,/父层.*keepSpace/);
  const change={svg,keepSpace:['bodice']};
  assert.match(sourceDiff(m,change).conflicts[0].reason,/父层/);
  const preview=sourceDiff(m,{...change,accept:['bodice']});
  assert.deepEqual(preview.conflicts,[]);
  assert.deepEqual(preview.aligned,['bodice']);
});

test('换稿 · 不能可靠补偿时不改原稿，不改输入树',()=>{
  const m=seamFixture(),s=documentSession(m),base=structuredClone(m);
  for(const [edit,reason] of [
    [(g)=>g[1].transform='scale(0)',/退化/],
    [(g)=>g[1].mask='url(#skirt-cut)',/蒙版/],
    [(g)=>g[2][1].style='transform:translate(1px)',/CSS/],
    [(_,svg)=>svg.push(['use',{href:'#linen'}]),/复用/],
    [(g)=>g.push(['svg',{}]),/普通绘片/]
  ]){
    const svg=structuredClone(m.source.svg),g=indexTree(svg).get('bodice');
    g[1].transform='translate(6 0)';edit(g,svg);
    const input=structuredClone(svg);
    assert.throws(()=>s.dispatch({op:'source.reimport',svg,keepSpace:['bodice']}),reason);
    assert.deepEqual(svg,input);
  }
  for(const keepSpace of [true,'bodice',['missing'],['collar'],['cut-bodice'],['bodice','bodice']])
    assert.throws(()=>s.dispatch({op:'source.reimport',svg:m.source.svg,keepSpace}),/keepSpace/);
  assert.deepEqual(m,base);
});
