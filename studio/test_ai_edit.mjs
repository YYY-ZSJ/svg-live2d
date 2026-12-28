import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {modelingFixture} from './test_modeling_fixture.mjs';
import {documentSession} from './model.mjs';
import {planEdits} from './ai-edit.mjs';
import {editFile} from './ai-output.mjs';
import {findItems,projectBrief,sampleItems,checkSamples} from './ai-query.mjs';
import {editorAI} from './ai-editor.mjs';
import {reviewFrames} from './ai-task.mjs';

const load=name=>JSON.parse(readFileSync(new URL('examples/'+name+'.svgrig.json',import.meta.url)));
const main=m=>structuredClone({source:m.source,pose:m.pose,animation:m.animation,rig:m.rig});
const cue={id:'wink',at:.5,face:{yaw:.5,blink:1}};

test('查局部图层不传路径。按类型检索、分页、姿态时刻和世界矩阵均可独立查询',()=>{
  const m=modelingFixture(),q=findItems(m,{kind:'nodes',q:'seam',limit:1});
  assert.equal(q.items[0].id,'seam');
  assert.ok(!JSON.stringify(q).includes('Q48'));
  assert.equal(findItems(m,{kind:'bones',limit:1}).next,1);
  assert.equal(findItems(m,{kind:'bones',cursor:1}).items[0].id,'lower');
  const r=sampleItems(m,{times:[1.5,0],params:['bend'],bones:['upper'],space:'solved'});
  assert.deepEqual(r.columns,['seconds','bend','solved.upper']);
  assert.equal(r.rows[0][1],35);
  assert.deepEqual(r.rows[1][2],[1,0,0,1,25,50]);
  assert.throws(()=>findItems(m,{kind:'paths'}));
  assert.throws(()=>sampleItems(m,{params:['bend'],times:[6]}));
});

test('同一短指令按工程映射，试算不改主轴。组合编辑跨重开只需一次撤销',()=>{
  for(const [name,yaw] of [['crystal',9],['pink-costume',6]]){
    const s=documentSession(load(name)),original=main(s.model),before=s.model.revision;
    const request={revision:before,face:{blink:.25},cues:[cue]};
    const {command,preview,cues}=planEdits(s,request),draft=s.preview(command);
    assert.equal(projectBrief(s.model).face.yaw,'yaw');
    assert.equal(preview.commands,3);
    assert.deepEqual(main(s.model),original);
    assert.deepEqual(draft.model.animation.tracks,s.model.animation.tracks);
    const reopened=documentSession(JSON.parse(JSON.stringify(draft.model)));
    assert.deepEqual(reviewFrames(draft.model,request,cues),[null,.42,.5,.62]);
    assert.equal(checkSamples(reopened.model,[{at:.5,values:{yaw,blink:1}}]),2);
    reopened.dispatch({op:'undo'});
    assert.deepEqual(main(reopened.model),original);
    reopened.dispatch({op:'redo'});
    assert.deepEqual(main(reopened.model),main(draft.model));
    assert.throws(()=>reopened.dispatch(command),/版本冲突/);
  }
});

test('按名调时、减重、启停，仅更新指定通道，拒绝破坏多帧或共享片段',()=>{
  const s=documentSession(load('crystal'));
  const apply=c=>s.dispatch(planEdits(s,{cues:[c]}).command);
  apply(cue);
  apply({edit:'wink',at:.7,face:{yaw:-.25},weight:.8,enabled:false});
  const layer=s.model.animation.layers.find(r=>r.id==='wink');
  assert.equal(layer.enabled,false);assert.equal(layer.weight,.8);
  assert.ok(Math.abs(layer.start-.62)<1e-10);
  apply({edit:'wink',enabled:true,weight:1});
  checkSamples(s.model,[{at:.7,values:{yaw:-4.5,blink:1}}]);
  assert.throws(()=>apply(cue),/已存在/);
  s.dispatch({op:'motion-layer',id:'share',clip:'wink'});
  assert.throws(()=>apply({edit:'wink',weight:.4}),/独占/);
  s.dispatch({op:'undo'});
  s.dispatch({op:'motion-clip',id:'wink',tracks:{yaw:[[0,0],[.1,8]]}});
  assert.throws(()=>apply({edit:'wink',at:1}),/额外动画/);
});

test('骨属性、原稿改色、保形网格和动画同批编辑，原稿都能撤回',()=>{
  const s=documentSession(modelingFixture()),before=main(s.model);
  const {command,preview}=planEdits(s,{paint:[{ids:['seam','stitch'],attrs:{stroke:'#112233'}}],
    mesh:{id:'woven',grid:[8,4]},cues:[{at:.7,bones:{lower:{angle:25}}}]});
  assert.equal(preview.mesh.rows[0].points[0],15);
  s.dispatch(command);
  assert.ok(s.model.rig.skins.find(r=>r.id==='woven').mesh.vertices.length>=45);
  assert.equal(s.inspect('seam').attrs.stroke,'#112233');
  assert.equal(s.model.animation.clips.at(-1).propertyTracks[0].channel,'angle');
  s.dispatch({op:'undo'});
  assert.deepEqual(main(s.model),before);
});

test('错误定位到操作，失败不改文档，不合格的最终表现不写入',()=>{
  const s=documentSession(modelingFixture()),before=structuredClone(s.model);
  const run=spec=>editFile('-',s,spec,[]);
  const spec={values:{turn:10},paint:[{ids:['paper','unknown'],attrs:{fill:'#357'}}]};
  assert.throws(()=>run(spec),err=>err.at==='paint[0].unknown.fill');
  assert.throws(()=>s.dispatch(planEdits(s,spec).command),err=>err.commandIndex===2);
  assert.deepEqual(s.model,before);
  assert.throws(()=>run({cues:[{at:.5,values:{bend:20},weight:0}],expect:[{at:.5,values:{bend:20}}]}),
    err=>err.at==='expect[0].values.bend'&&!!err.hint);
  for(const bad of [{values:{turn:90}},{map:{blah:'turn'}},{face:null},{face:[]},{mesh:null},
    {cues:[{at:.7,values:{bend:10},in:null}]},{paint:[{id:'paper'}]},{revision:123},{ops:[{op:'undo'}]},
    {values:{turn:30},region:[0,0,1,0]},{values:{turn:30},times:[99]}])assert.throws(()=>run(bad));
  assert.deepEqual(s.model,before);
});

test('按静止画幅框选只取局部，保留上级绑定，未命名绘片指向实际可改的组',()=>{
  const m=modelingFixture();
  const hit=findItems(m,{region:[50,46,10,5],q:'seam',detail:true});
  const [seam]=hit.items;
  assert.equal(seam.parent,'sleeve');
  assert.deepEqual(seam.bindings,[['skins','woven','sleeve'],['forms',m.rig.forms[0].id,'sleeve']]);
  assert.equal(seam.declared.stroke,'#fac650');
  assert.equal(seam.declared['stroke-width'],'3');
  assert.equal(findItems(m,{region:[50,46,10,5],q:'seam',inside:true}).total,0);
  const arm=load('ai-arm');
  const opt={region:[15,32,50,10],q:'sleeve',detail:true};
  const [sleeve]=findItems(arm,opt).items;
  assert.equal(sleeve.unnamedChildren,true);assert.equal(sleeve.id,'sleeve');
  assert.equal(findItems(arm,{...opt,inside:true}).total,0);
  assert.throws(()=>findItems(arm,{region:[0,0,-1,1]}));
  assert.throws(()=>findItems(arm,{region:[1,1,1,1],kind:'bones'}));
});

test('按名单精查绘片，缺项单列，表格可原样还原每个图层的声明和绑定',()=>{
  const model=modelingFixture();
  const ids=['seam','absent','sleeve'];
  const raw=findItems(model,{ids,detail:true});
  assert.deepEqual(raw.items.map(r=>r.id),['seam','sleeve']);
  assert.deepEqual(raw.missing,['absent']);
  const table=findItems(model,{ids,detail:'table'});
  assert.deepEqual(table.missing,['absent']);
  assert.equal(table.common.kind,'nodes');
  assert.deepEqual(table.common.bindings,raw.items[0].bindings);
  const rows=table.rows.map(row=>({...table.common,...Object.fromEntries(table.cols
    .map((col,i)=>[col,row[i]]).filter(([,v])=>v!==null))}));
  assert.deepEqual(rows,JSON.parse(JSON.stringify(raw.items)));
  const head=findItems(model,{ids,detail:'table',limit:1});
  const tail=findItems(model,{ids,detail:'table',cursor:head.next});
  assert.equal(head.rows[0][0],'seam');assert.equal(tail.rows[0][0],'sleeve');
  assert.equal(findItems(model,{ids:['none'],detail:'table'}).rows.length,0);
  const opt={region:[48,44,14,8],q:'seam',detail:'table'};
  assert.equal(findItems(model,opt).rows[0][0],'seam');
  for(const q of [{ids:[]},{ids:null},{ids:[1]},{ids:['a','a']},{ids,q:'sleeve'},{ids,region:opt.region},
    {ids,kind:'params'},{q:['']},{q:[]},{q:Array(9).fill('b')},{detail:'tabel'}])
    assert.throws(()=>findItems(model,q));
});

test('按多个关键词只列一次结果，参数表可一次完整取回，普通查询保持原上限',()=>{
  const model=modelingFixture();
  const page=findItems(model,{kind:'params',q:['ben','bend','smile'],detail:'table',limit:160});
  assert.deepEqual(page.rows.map(r=>r[0]),['bend','smile']);
  assert.equal(page.common.kind,'params');
  const tracks=findItems(model,{kind:'tracks',q:['bend','turn'],at:.5,detail:'table'});
  assert.deepEqual(new Set(tracks.rows.map(r=>r[0])),new Set(['turn','bend']));
  assert.throws(()=>findItems(model,{kind:'params',limit:21}),/20/);
  assert.throws(()=>findItems(model,{kind:'params',detail:'table',limit:161}),/160/);
  assert.throws(()=>findItems(model,{kind:'nodes',detail:'table',limit:21}),/20/);
});

test('重烘修前修后峰值与边界保留在八个默认校样内，显式时间优先',()=>{
  const model=modelingFixture(),bake={refresh:{range:[.35,1.15],beforeWorst:{time:.79}},worst:{time:.7083}};
  assert.deepEqual(reviewFrames(model,{},[],undefined,bake),[.35,.7083,.79,1.15]);
  const cues=Array.from({length:49},(_,i)=>({at:i/24,span:[i/24,i/24]}));
  const selected=reviewFrames(model,{values:{turn:2}},cues,undefined,bake);
  assert.equal(selected.length,8);
  for(const t of [null,0,.35,.7083,.79,1.15,2])assert.ok(selected.includes(t));
  assert.deepEqual(reviewFrames(model,{times:[1.15,.35]},cues,undefined,bake),[1.15,.35]);
  assert.deepEqual(reviewFrames(model,{},[],undefined,{refresh:{range:[0,1]}}),[0,1]);
});

test('在编辑器试算阵风自动停在修前偏差最大处，保留零时刻覆盖和原始主轴',()=>{
  const s=documentSession(load('ai-ribbon'));
  const job=part=>JSON.parse(readFileSync(new URL('examples/ai-ribbon.'+part+'.json',import.meta.url)));
  s.dispatch(planEdits(s,job('rig')).command);
  const before=main(s.model),shown=[];
  const ai=editorAI({session:()=>s,display:(cmd,draft,t)=>shown.push(t)});
  const gust=job('gust'),reply=ai.preview(gust);
  const peak=reply.dynamics.bake.refresh.beforeWorst.time;
  assert.ok(peak>.7&&peak<.9);
  assert.equal(reply.at,peak);
  assert.equal(ai.preview(gust,0).at,0);
  assert.equal(ai.preview({...gust,times:[.41]}).at,.41);
  assert.deepEqual(shown,[peak,0,.41]);
  assert.deepEqual(main(s.model),before);
});

test('查动作层保留非默认时钟与混合模式，普通实例继续省略这些列',()=>{
  const model=load('crystal');
  const base={clip:'shared',start:0,end:1.5,enabled:true,rate:1,offset:0,mode:'override',loop:false};
  const clock={rate:-1.5,offset:1.5,loop:true,mode:'add',fadeCurve:'sine',eventMinWeight:0,volume:0,pan:-.3,muted:false};
  model.animation.layers=[{...base,id:'once'},{...base,...clock,id:'again'}];
  const [once,again]=findItems(model,{kind:'layers'}).items;
  for(const [key,value] of Object.entries(clock)){
    assert.equal(Object.hasOwn(once,key),false);
    assert.equal(again[key],value);
  }
});
