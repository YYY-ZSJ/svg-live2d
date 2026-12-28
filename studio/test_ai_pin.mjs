import test from 'node:test';
import assert from 'node:assert/strict';
import {documentSession} from './model.mjs';
import {blankProject} from './project-settings.mjs';
import {prepareEdit} from './ai-task.mjs';
import {sampleItems,findItems} from './ai-query.mjs';
import {reviewRegion} from './ai-objects.mjs';
import {pinChoices} from './structure-pin.mjs';

function art(open=false){
  const m=blankProject('双针',180,160);
  const shape=(id,angle)=>['path',{id,d:'M20 20L42 20L22 24Z',transform:'rotate('+(open?angle:0)+' 20 20)'}];
  m.source.svg.push(['g',{id:'case',transform:'translate(25 18)'},shape('hour',35),shape('trim',35),shape('minute',-64)]);
  return m;
}
const pose=()=>({posed:art(true),kind:'accessory',at:.5});

test('双稿自动分组保持同轴独立角度，同运动的底色和高光只建一骨',()=>{
  const s=documentSession(art()),before=structuredClone(s.model);
  const {command,result}=prepareEdit(s,{pin:pose()});
  assert.equal(result.pin.count,2);
  assert.deepEqual(result.pin.parts.map(p=>[p.root,p.pieces,p.angle]),[[[45,38],2,35],[[45,38],1,-64]]);
  assert.deepEqual(s.model,before);
  s.dispatch(command);
  const r=documentSession(JSON.parse(JSON.stringify(s.model)));
  assert.deepEqual(pinChoices(r.model).map(c=>c.targets),[['hour','trim'],['minute']]);
  const {rows}=sampleItems(r.model,{times:[0,.5,1],params:['swing1','swing2']});
  assert.deepEqual(rows.map(([t,...v])=>[t,...v.map(Math.round)]),[[0,0,0],[.5,35,-64],[1,0,0]]);
  r.dispatch({op:'undo'});
  assert.deepEqual(r.model.rig,before.rig);
  r.dispatch({op:'redo'});
  assert.deepEqual(r.model.rig,s.model.rig);
});

test('明确选件允许分开控制同向图层，拒绝重复、越界和无名运动',()=>{
  const s=documentSession(art()),plan=spec=>prepareEdit(s,{pin:{...pose(),...spec}});
  const parts=['hour','trim'].map(target=>({target,parameter:'drive_'+target}));
  const result=plan({parts}).result;
  assert.deepEqual(result.pin.parts.map(p=>p.parameter),['drive_hour','drive_trim']);
  assert.throws(()=>plan({at:999}),e=>e.at==='pin.at');
  assert.throws(()=>plan({parts:[parts[0],parts[0]]}),e=>e.at==='pin.parts[1]');
  assert.throws(()=>plan({parts:[{target:'hour',parameter:'constructor'}]}),/无效驱动/);
  assert.throws(()=>plan({targets:[]}),/非空/);
  assert.throws(()=>plan({parts:[{target:'minute',tip:[2,3]}]}),/不可混用/);
  const posed=art(true);
  posed.source.svg.push(['path',{d:'M0 0H4V9Z'}]);
  assert.throws(()=>plan({posed}),/无 ID/);
  assert.equal(plan({posed,parts}).result.pin.count,2);
  assert.equal(s.model.revision,0);
});

test('按坐标批量设刚体父子并驱动，当帧子骨世界位置与手算一致',()=>{
  const s=documentSession(art());
  const rig=[{id:'main',root:[45,38],targets:['hour','trim']},
    {id:'child',root:[54,38],parent:'main',targets:['minute']}];
  const {draft,result}=prepareEdit(s,{rig,cues:[{at:.5,bones:{main:{angle:90},child:{angle:-90}}}]});
  assert.equal(result.commands,7);
  assert.equal(result.rig.check.ok,true);
  const {rows}=sampleItems(draft.model,{times:[0,.5],bones:['child']});
  assert.deepEqual(rows.map(r=>r[1].map(v=>+v.toFixed(8))),[[1,0,0,1,54,38],[1,0,0,1,45,47]]);
  assert.throws(()=>prepareEdit(s,{rig:rig.toReversed()}),e=>e.at==='rig[0]');
  assert.throws(()=>prepareEdit(s,{rig:[rig[0],{...rig[1],targets:['hour']}]}),/重复/);
  assert.throws(()=>prepareEdit(s,{rig:[rig[0],{...rig[1],targets:['case']}]}),/只绑定一层/);
  assert.equal(s.model.revision,0);
});

test('按标签框选组，按源稿变换取多个部件的固定画幅',()=>{
  const m=art(),q=findItems(m,{tag:'g',region:[45,38,12,10],detail:true});
  assert.equal(q.items.length,1);
  assert.equal(q.items[0].id,'case');
  assert.deepEqual(reviewRegion(m,{focus:['hour','minute'],padding:3}),[42,35,28,10]);
  assert.deepEqual(findItems(m,{tag:'path'}).items.map(i=>i.id),['hour','trim','minute']);
  assert.throws(()=>findItems(m,{tag:'path',kind:'bones'}),/SVG/);
  for(const request of [{focus:[]},{focus:'missing'},{padding:3},{focus:'case',padding:-2},{focus:'hour',region:m.view}]){
    assert.throws(()=>reviewRegion(m,request),/focus|padding/);
  }
});
