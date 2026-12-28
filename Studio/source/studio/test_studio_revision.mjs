import test from 'node:test';
import assert from 'node:assert/strict';
import {documentSession,indexTree} from './model.mjs';
import {modelingFixture} from './test_modeling_fixture.mjs';
import {layerMappings} from './reimport-mapping.mjs';
import {expressionLesson,revisedEyes} from './example-expression.mjs';
import {sourceDiff,meshCoverage} from './source-reimport.mjs';

test('A01 · 眼睛改色、袖子改名、新增发夹，绑定和未改图层保留，一次撤销',()=>{
  const m=modelingFixture(),s=documentSession(m),before=structuredClone(m.source),rig=structuredClone(m.rig);
  const svg=structuredClone(m.source.svg),fresh=indexTree(svg);
  fresh.get('sleeve')[1].id='sleeve_new';fresh.get('palm')[1].fill='#000';
  fresh.get('character').push(['circle',{id:'pin',r:'2'}]);
  const cmd={op:'source.reimport',svg},diff=sourceDiff(m,cmd);
  assert.ok(diff.added.includes('pin'));assert.ok(diff.conflicts.some(c=>c.id==='sleeve'));
  assert.throws(()=>s.dispatch(cmd));assert.equal(m.revision,0);
  s.dispatch({...cmd,remap:{sleeve_new:'sleeve'}});
  assert.ok(s.index.has('pin')&&s.index.has('sleeve'));assert.equal(s.index.get('palm')[1].fill,'#000');
  assert.deepEqual(m.rig,rig);documentSession(structuredClone(m));
  s.dispatch({op:'undo'});assert.deepEqual(m.source,before);assert.ok(!s.index.has('pin'));
});
test('A01 · 拒绝拓扑冲突，跳过保留原层，不接受重复、主动内容和过期草案',()=>{
  const m=modelingFixture(),s=documentSession(m),svg=structuredClone(m.source.svg);
  const path=indexTree(svg).get('ring')[1];path.d='M1 2 L3 4';
  const cmd={op:'source.reimport',svg};
  assert.throws(()=>s.dispatch(cmd),/ring/);
  s.dispatch({...cmd,skip:['ring']});assert.notEqual(s.index.get('ring')[1].d,path.d);
  assert.throws(()=>s.dispatch({...cmd,expectRevision:-1}));
  assert.throws(()=>s.dispatch({...cmd,svg:[...svg,['script',{}]]}));
  assert.throws(()=>s.dispatch({...cmd,svg:[...svg,['g',{id:'hand'}]]}));
});
test('A01 · 同时跳过缺失的父层和子层，按原始层序一次还原',()=>{
  const m=modelingFixture(),svg=structuredClone(m.source.svg),tree=indexTree(svg),parent=tree.get('character');
  parent.splice(parent.indexOf(tree.get('hand')),1);
  const diff=sourceDiff(m,{svg,skip:['palm','hand']});
  assert.deepEqual(diff.svg,m.source.svg);assert.deepEqual(diff.conflicts,[]);
});

test('A02 · 24 帧压至 16 帧，骨、材质、参数、事件同步，重开、撤销、冲突回滚',()=>{
  const m=modelingFixture(),s=documentSession(m);
  s.dispatch({op:'motion-clip',id:'swing',duration:1,tracks:{turn:[[0,0],[1,10]]},events:[{id:'hit',name:'hit',time:.5}]});
  s.dispatch({op:'material-set',owner:'clip',clip:'swing',id:'flash',value:{target:'gold',keys:[{at:.5,alpha:1},{at:1,alpha:0}]}});
  s.dispatch({op:'property-set',clip:'swing',id:'wrist',value:{kind:'bone',target:'lower',channel:'angle',keys:[[0,0],[.5,60],[1,0]]}});
  const prev=structuredClone(m.animation),cmd={op:'motion-range',clip:'swing',from:0,to:1,end:16/24,resize:true};
  s.dispatch(cmd);const a=m.animation.clips[0];
  assert.equal(a.duration,2/3);assert.equal(a.events[0].time,1/3);assert.equal(a.materials[0].keys[0].at,1/3);
  assert.equal(a.tracks.turn[1][0],2/3);assert.equal(a.propertyTracks[0].keys[1][0],1/3);
  const restored=documentSession(JSON.parse(JSON.stringify(m)));restored.dispatch({op:'undo'});
  assert.deepEqual(restored.model.animation,prev);
  assert.throws(()=>s.dispatch({...cmd,from:0,to:1/3,end:2/3,resize:false}));
  assert.deepEqual(m.animation.clips[0],a);
});

test('A01 · 内部无名绘制对象、色值与文字归到最近有名层，忽略属性顺序和自动编号',()=>{
  const m=expressionLesson(),copy=structuredClone(m.source.svg),tree=indexTree(copy);
  tree.get('iris0')[2][1]={id:'native-ellipse-1',...Object.fromEntries(Object.entries(tree.get('iris0')[2][1]).reverse())};
  const diff=()=>sourceDiff(m,{svg:copy,generatedIds:['native-ellipse-1']});
  assert.deepEqual(diff().changed,[]);assert.deepEqual(diff().added,[]);assert.deepEqual(diff().automatic,['native-ellipse-1']);
  tree.get('iris0')[2][1].fill='#156784';
  assert.deepEqual(diff().changed,['iris0']);
  tree.get('iris0').push(['text',{},'瞳色']);
  const changed=sourceDiff(m,{svg:revisedEyes(m)});
  assert.deepEqual(changed.changed,['head','iris0','iris1']);assert.deepEqual(changed.conflicts,[]);
  assert.deepEqual(new Set(changed.added),new Set(['plum-pin','spark0','spark1']));
});

test('A01 · 原稿把一层拆成两组，按实际绘制顺序重组并保留绑定；拒绝跨层或重用',()=>{
  const m=modelingFixture(),s=documentSession(m),svg=structuredClone(m.source.svg),before=structuredClone(m.source);
  const tree=indexTree(svg),character=tree.get('character'),sleeve=tree.get('sleeve');
  character.splice(character.indexOf(sleeve),1,['g',{id:'fabric'},sleeve[2]],['g',{id:'thread'},...sleeve.slice(3)]);
  const cmd={op:'source.reimport',svg,...layerMappings('thread, fabric = sleeve')};
  const diff=sourceDiff(m,cmd);
  assert.deepEqual(diff.conflicts.map(c=>c.id),['textile','seam','stitch']);
  assert.throws(()=>s.dispatch(cmd),/父层变化/);
  const oldRig=structuredClone(m.rig);
  s.dispatch({...cmd,accept:diff.conflicts.map(c=>c.id)});
  assert.deepEqual(s.index.get('sleeve').slice(2).map(n=>n[1].id),['fabric','thread']);
  assert.deepEqual(m.rig,oldRig);s.dispatch({op:'undo'});assert.deepEqual(m.source,before);
  assert.throws(()=>sourceDiff(m,{svg,...layerMappings('fabric, hand = sleeve')}),/跨越/);
  assert.throws(()=>sourceDiff(m,{svg,...layerMappings('thread, ring = sleeve')}),/同一父组/);
  for(const text of ['thread, thread=sleeve','hand=x\nhand=y','hand=x\nring=x','abc','a=b=c'])assert.throws(()=>layerMappings(text));
});

test('A01 · 没有 viewBox 的原画按实际尺寸验稿，允许等价单位和显式补框',()=>{
  const m=modelingFixture(),a=m.source.svg[1];
  delete a.viewBox;
  Object.assign(a,{width:'200px',height:'120'});
  const svg=structuredClone(m.source.svg);
  svg[1].width='150pt';
  assert.deepEqual(sourceDiff(m,{svg}).conflicts,[]);
  svg[1].height='121px';
  assert.throws(()=>sourceDiff(m,{svg}),/原稿画幅/);
  svg[1].viewBox='0,0 200 120';
  assert.deepEqual(sourceDiff(m,{svg}).conflicts,[]);
  svg[1].viewBox='1 0 200 120';
  assert.throws(()=>sourceDiff(m,{svg}),/原稿画幅/);
});

test('换稿嵌套网格各自量局部轮廓，隐藏与不可测目标单列，不把整组平移当成溢出',()=>{
  const child=['rect',{id:'patch',width:'8',height:'4',transform:'translate(1 2)'}];
  const parent=['g',{id:'cloth',transform:'translate(200 40) rotate(23)'},child];
  const mesh={vertices:[[0,0],[10,0],[10,10],[0,10]]};
  const model={view:[0,0,480,135],source:{svg:['svg',{},parent]},
    rig:{skins:['patch','cloth'].map(target=>({id:'skin-'+target,target,mesh}))}};
  assert.deepEqual(meshCoverage(model),[]);
  child[1].transform='translate(3 2)';
  assert.deepEqual(meshCoverage(model),[{id:'skin-cloth',target:'cloth',reason:'轮廓越过网格'}]);
  child[1].display='none';
  assert.deepEqual(meshCoverage(model).map(c=>c.reason),['需手工核对范围','需手工核对范围']);
});
