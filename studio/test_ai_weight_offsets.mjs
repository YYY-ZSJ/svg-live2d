import test from 'node:test';
import assert from 'node:assert/strict';
import {grip} from './example-grip.mjs';
import {materialSamples} from './ai-weights-plan.mjs';
import {importedOffsets,offsetFixture} from './test_interop_offset_fixture.mjs';
import {importedMesh,importedLinks} from './test_interop_mesh_fixture.mjs';
import {prepareImport,exportFormat} from './interop.mjs';
import {documentSession} from './model.mjs';
import {findItems} from './ai-query.mjs';
import {prepareEdit} from './ai-task.mjs';
import {queryWeights,weightsHelp} from './ai-weights.mjs';

const json=v=>JSON.parse(JSON.stringify(v)),fmt='spine-4.2';
const clip='SpineClip.ripple',selection={id:'blue',clip,bone:'arm'};
const query={...selection,vertices:[3,4],from:.39,to:.46};
const set=[[.4,3,1,4],[.4,4,2,1],[.45028,3,1,3]];
const read=(m,options)=>queryWeights(m,{...query,...options});
const edit=(session,options,extra)=>prepareEdit(session,{weights:{offsets:{...selection,set,...options},...extra}});
const track=m=>m.animation.clips.find(c=>c.id===clip).propertyTracks[0];
function reimport(data){
  const {model,options}=offsetFixture(),session=documentSession(model);
  const plan=prepareImport(model,fmt,json(data),{...options,animation:'swing'});
  assert.deepEqual(plan.report.losses,[]);
  session.dispatch(plan.command);
  return model;
}

test('按局部秒、顶点和影响骨查看长键，分页可续，单精度端点仍能查回',()=>{
  const {model}=importedOffsets();
  const guide=weightsHelp.offsets;
  assert.deepEqual(queryWeights(model,guide.query),read(model));
  assert.equal(prepareEdit(documentSession(model),guide.do).result.weights.offsets.changed,1);
  const [item]=findItems(model,{kind:'tracks',clip,q:track(model).id,at:.4}).items;
  assert.deepEqual(item.around[1],[.4,{length:10},'linear']);
  const a=read(model,{limit:1}),b=read(model,{cursor:a.next});
  assert.deepEqual([a.revision,a.precision,a.clock,a.total,a.keys[0]],[1,'float32','clip',2,[.4,'linear',[[0,2],[0,1]]]]);
  assert.equal(a.next,1);
  assert.equal(b.next,undefined);
  assert.deepEqual(b.keys,read(model,{from:.45028,to:Math.fround(.45028)}).keys);
  assert.deepEqual(b.keys[0][2],[[0,1.8549],[0,.92745]]);
  assert.deepEqual(read(model,{from:.401,to:.402}).keys,[]);
  assert.deepEqual(read(model,{vertices:[4,3],bone:'base'}).keys[0][2],[[0,.5],[2,0]]);
  assert.deepEqual(read(model,{bone:undefined}).keys[0][2],[[1,1],[0,.8125]]);
});

test('未启用备用动作的三处逐骨偏移合成一次历史，重开撤销重做，未选点和主轴事件不变',()=>{
  const {model,session}=importedOffsets(),before=json(model);
  const {result,draft,command}=edit(session);
  assert.deepEqual(json(model),before);
  const {offsets,final}=result.weights;
  assert.deepEqual([result.commands,offsets.clock,offsets.layers,offsets.sliders,offsets.keys,offsets.changed,final.unresolved],
    [1,'clip',0,0,2,3,0]);
  const expected=structuredClone(before),keys=track(expected).keys;
  for(const [time,i,x,y] of set){
    const row=keys.find(k=>Math.fround(k[0])===Math.fround(time))[1][i];
    row[2].arm=[x-row[0],y-row[1]];
  }
  assert.deepEqual(json(draft.model.animation),expected.animation);
  assert.deepEqual(read(draft.model,{bone:'base'}),{...read(model,{bone:'base'}),revision:2});
  assert.deepEqual(read(draft.model).keys.map(k=>k[2]),[[[1,4],[2,1]],[[1,3],[0,.92745]]]);
  session.dispatch(command);
  const back=documentSession(json(model));
  assert.deepEqual(back.model.animation,expected.animation);
  back.dispatch({op:'undo'});
  assert.deepEqual(back.model.animation,before.animation);
  back.dispatch({op:'redo'});
  assert.deepEqual(back.model.animation,expected.animation);
  assert.deepEqual(back.model.rig,before.rig);
  const baseline=exportFormat(before,fmt).data,out=exportFormat(back.model,fmt).data;
  assert.deepEqual(baseline.animations.ripple.attachments.default.sleeve.band.deform,[
    {time:0},{time:.4,offset:12,vertices:[4,0,0,-4,0,-1,0,-2],curve:[.56,.2,.8,.85]},{time:1}
  ]);
  // Only this interval requires Studio samples after the edit. Compare
  // every emitted value, including all untouched curves in the other clips.
  const dense=json(before);
  delete dense.interop[fmt].deformCurves[clip][track(dense).id];
  const original=exportFormat(dense,fmt).data;
  const change=out.animations.ripple.attachments.default.sleeve.band.deform;
  assert.deepEqual(change[1],{time:.4,offset:12,vertices:[4,0,2,-8,0,-1,4,-2]});
  // Vertex 3/4 arm vectors occupy entries 2,3 and 6,7 in this packed span.
  const prior=original.animations.ripple.attachments.default.sleeve.band.deform;
  assert.equal(prior.length,12);
  assert.deepEqual(prior[2],{time:.45028000000000007,offset:12,vertices:[3.7098,0,0,-3.7098,0,-.92745,0,-1.8549]});
  prior[1].vertices.splice(2,2,2,-8);prior[1].vertices.splice(6,2,4,-2);
  prior[2].vertices.splice(2,2,2,-6);
  assert.deepEqual(out,original);
  const again=reimport(out);
  for(const bone of ['base','arm'])assert.deepEqual(read(again,{bone}).keys,read(model,{bone}).keys);
});

test('保留未修改的控制柄、当前曲线和阶跃，导回能重新采样目标顶点',()=>{
  const {model,session}=importedOffsets();
  const curve=[.1,.15,.7,.9],keys=track(model).keys;
  keys[1][2]=curve;keys[2][2]='step';
  const prior=json(keys),queryCurve=read(model).keys[0][1];
  queryCurve[0]=.9;
  assert.deepEqual(keys,prior);
  const {draft,result}=edit(session,{},{from:.4,to:.45028});
  assert.deepEqual(result.weights.final.window,[.4,Math.fround(.45028)]);
  assert.deepEqual(track(draft.model).keys.map(k=>k[2]),prior.map(k=>k[2]));
  const data=exportFormat(draft.model,fmt).data;
  const packed=data.animations.ripple.attachments.default.sleeve.band.deform;
  const dt=keys[2][0]-keys[1][0];
  assert.deepEqual(packed[1].curve,[.4+.1*dt,.15,.4+.7*dt,.9]);
  assert.equal(packed[2].curve,'stepped');
  const again=reimport(data);
  for(const time of [.4,.45028]){
    const one=m=>read(m,{from:time,to:time}).keys[0][2];
    assert.deepEqual(one(again),one(draft.model));
  }
});

test('公共偏移保留分骨差，主轴和片段各自独立，隐藏引用不能篡改主件',()=>{
  const {model,session}=importedOffsets();
  const trial=edit(session,{clip:undefined,bone:undefined,set:[[.4,3,2,3]]});
  const main=trial.draft.model;
  assert.equal(trial.result.weights.offsets.clock,'main');
  assert.deepEqual(read(main,{clip:undefined}).keys[0][2],[[1,4],[0,1]]);
  assert.deepEqual(read(main,{clip:undefined,bone:'base'}).keys[0][2],[[3,2],[0,.5]]);
  assert.deepEqual(main.animation.clips,model.animation.clips);
  const linked=importedLinks('swing'),before=exportFormat(linked.model,fmt).data;
  const {draft}=edit(linked.session,{id:'gold',set:[[.4,2,1,2]]});
  const after=exportFormat(draft.model,fmt).data;
  const a=before.animations.ripple.attachments,b=after.animations.ripple.attachments;
  assert.deepEqual(a.default,b.default);
  assert.notDeepEqual(a.special,b.special);
  assert.throws(()=>edit(linked.session,{id:'jade'}),/继承主件/);
});

test('独立片段按局部秒改值，握刀滑块继续在原主轴时钟上播放修订动作',()=>{
  const model=grip(),session=documentSession(model);
  const offsets={id:'sleeve',clip:'power-up',set:[[1,0,.1,0]]};
  const {draft,result}=prepareEdit(session,{weights:{offsets}});
  assert.equal(result.weights.offsets.sliders,1);
  assert.deepEqual(result.weights.final.window,[0,1]);
  assert.deepEqual(draft.model.rig,model.rig);
  const sample=m=>materialSamples(m,new Set(['sleeve']));
  const before=sample(model),after=sample(draft.model);
  for(const [t,expected] of [[0,0],[.8,.05575785],[1.6,.1],[2.6,.01579436]]){
    const [x,y]=before(t)[0].state.points[0],[u,v]=after(t)[0].state.points[0];
    assert.ok(Math.abs(Math.hypot(u-x,v-y)-expected)<1e-6);
  }
});

test('整批拒绝浮点重合、缺键、翻面、不存在的影响和受保护点，失败不改变原稿',()=>{
  const {model,session}=importedOffsets(),before=json(model);
  for(const [patch,reason] of [
    [{clip:''},/片段 ID/],[{clip:'missing'},/片段不存在/],[{bone:'none'},/目标骨/],
    [{set:[[.4,3,1,4],[Math.fround(.4),3,2,3]]},e=>e.at==='weights.offsets.set[1]'&&/重复/.test(e.message)],
    [{set:[[.4,4,1,4],[.41,3,2,3]]},/没有修形键/],[{set:[[.4,3,0,-100]]},/折叠/],
    [{set:[[.4,10,1,4]]},/顶点需要/],[{set:[[.4,3,0,2]]},/没有改动/],[{set:[[.4,3,1,NaN]]},/顶点/]
  ])assert.throws(()=>edit(session,patch),reason);
  assert.throws(()=>edit(session,{}, {from:.41}),/所有修改/);
  for(const patch of [{vertices:[]},{vertices:[1,1]},{from:.8},{limit:13},{cursor:-1},{to:2}])
    assert.throws(()=>read(model,patch));
  assert.deepEqual(json(model),before);
  assert.throws(()=>edit(importedMesh('swing').session,{set:[[.4,0,1,1]]}),/不受 arm 影响/);
  model.rig.skins[0].foldGuard={pins:[3]};
  assert.deepEqual(read(model).pinned,[3]);
  assert.throws(()=>edit(session),/保护点/);
  assert.equal(edit(session,{keepPins:false}).result.weights.offsets.changed,3);
  session.dispatch({op:'skin.topology',id:model.rig.skins[0].id,action:'splitFace',triangle:0,weights:[.4,.4,.2]});
  assert.throws(()=>edit(session,{set:[[.4,10,1,4]]}),/保形从属点/);
});
