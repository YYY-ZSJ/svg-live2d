import {test} from 'node:test';
import assert from 'node:assert/strict';
import {documentSession} from './model.mjs';
import {exportFormat,prepareImport} from './interop.mjs';
import {propertiesAt} from './property-tracks.mjs';
import {importedMesh,meshFixture} from './test_interop_mesh_fixture.mjs';
import {nativeMesh} from './interop-reader-refine.mjs';

const base='spine-4.2';
test('X02 · 含独立影响点的加权与刚性网格，混合动作、纯变形片段和事件重开',()=>{
  const {model,report,data}=importedMesh('swing');
  assert.deepEqual(report.losses,[]);
  assert.deepEqual([report.clips,report.meshes,report.deforms,report.outfits],[3,2,4,1]);
  const {model:restored}=documentSession(JSON.parse(JSON.stringify(model)));
  const [blue,gold]=restored.rig.skins;
  assert.deepEqual(blue.vertexWeights[2],{base:.5,arm:.5});
  assert.deepEqual(blue.bindOffsets[2],{base:[-2.5,-.5],arm:[2.5,.5]});
  assert.ok(!gold.bindOffsets);
  assert.equal(restored.animation.propertyTracks[0].keys.length,12);
  const offsets=propertiesAt(restored,Math.fround(.4)).deforms[blue.id];
  assert.deepEqual(propertiesAt(restored,.4).deforms[gold.id][1],[0,0]);
  assert.deepEqual(propertiesAt(restored,Math.fround(.4)).deforms[gold.id][1],[0,-2.5]);
  assert.deepEqual(offsets[2],[1,2.5,{base:[1,-2.5],arm:[-1,2.5]}]);
  const out=exportFormat(restored,base);
  assert.deepEqual(JSON.parse(JSON.stringify(out.data.skins)),data.skins);
  assert.deepEqual(Object.keys(out.data.animations),['swing','step','ripple']);
  assert.equal(out.data.animations.swing.events[0].int,7);
  assert.deepEqual(out.data.animations.swing.attachments.default.sleeve.band.deform[1].vertices,[4,0,0,-10]);
  assert.equal(out.data.animations.swing.attachments.default.sleeve.band.deform[1].offset,4);
  assert.ok(out.report.losses.every(x=>x.includes('外部图集')),out.report.losses.join(' '));
});
test('X02 · 权重和局部修形可编辑，逐骨差值不丢，撤销恢复',()=>{
  const {model,session}=importedMesh('swing'),blue=model.rig.skins[0],r=model.animation.propertyTracks[0];
  const value=structuredClone(r.keys[1][1]);value[2][0]+=3;
  const before=exportFormat(model,base).data;
  session.dispatch({op:'batch',commands:[
    {op:'skin.weight',id:blue.id,bone:'arm',vertex:2,weight:.7},
    {op:'property-key',id:r.id,time:.4,value,curve:'linear'}]});
  const {data,report}=exportFormat(model,base);
  assert.equal(data.skins[0].attachments.sleeve.band.vertices[18],.7);
  assert.deepEqual(data.animations.swing.attachments.default.sleeve.band.deform[1].vertices,[10,0,6,-10]);
  assert.ok(report.losses.some(s=>s.includes('主时间轴替代')));
  session.dispatch({op:'undo'});
  assert.deepEqual(exportFormat(model,base).data,before);
});
function readBack(data){
  const {model,options}=meshFixture(),session=documentSession(model);
  session.dispatch(prepareImport(model,base,JSON.parse(JSON.stringify(data)),options).command);
  return session;
}
for(const weight of [.4,1])test('X02 · 整片护腕改绑 arm '+weight+' 后保留同槽换装和各动作的修形',()=>{
  const {model,session}=importedMesh(),gold=model.rig.skins[1];
  const before=exportFormat(model,base).data;
  session.dispatch({op:'skin.weight',id:gold.id,bone:'arm',weight});
  const {model:edited}=documentSession(JSON.parse(JSON.stringify(model)));
  const {data,report}=exportFormat(edited,base);
  assert.deepEqual([report.slots,report.meshes,report.skins,report.animations],[1,2,2,3]);
  assert.ok(report.losses.every(s=>s.includes('外部图集')),report.losses.join(' '));
  assert.deepEqual(data.slots,before.slots);
  assert.deepEqual(data.skins[0],before.skins[0]);
  assert.deepEqual(data.animations.swing.events,before.animations.swing.events);
  const first=weight===1?[1,1,-40,20,1]:[2,1,-40,20,.4,0,0,20,.6];
  const stream=data.skins[1].attachments.sleeve.band.vertices;
  assert.equal(stream.length,first.length*4);
  assert.deepEqual(stream.slice(0,first.length),first);
  const {model:copy}=readBack(data);
  for(const [i,clip] of edited.animation.clips.entries()){
    const a=nativeMesh(edited,clip,edited.rig.skins[1]);
    const b=nativeMesh(copy,copy.animation.clips[i],copy.rig.skins[1]);
    for(const t of [0,.25,Math.fround(.4),.57,1]){
      const actual=b(t).flat();
      assert.ok(a(t).flat().every((v,j)=>Math.abs(v-actual[j])<1e-6),clip.id+' @ '+t);
    }
  }
  session.dispatch({op:'undo'});
  assert.deepEqual(exportFormat(model,base).data,before);
  session.dispatch({op:'redo'});
  assert.equal(JSON.stringify(exportFormat(model,base).data),JSON.stringify(data));
});
test('X02 · 加权护腕回导后整片再改，撤销可恢复，无剩余骨时拒绝',()=>{
  const {model,session}=importedMesh();
  const adjust={op:'skin.weight',id:model.rig.skins[1].id,bone:'arm'};
  session.dispatch({...adjust,weight:.4});
  const reloaded=readBack(exportFormat(model,base).data),copy=reloaded.model;
  reloaded.dispatch({...adjust,weight:.6});
  const result=exportFormat(copy,base).data;
  assert.deepEqual(result.skins[1].attachments.sleeve.band.vertices.slice(0,9),[2,1,-40,20,.6,0,0,20,.4]);
  reloaded.dispatch({...adjust,weight:1});
  assert.ok(copy.rig.skins[1].vertexWeights.every(row=>row.arm===1&&!row.base));
  assert.equal(exportFormat(copy,base).data.skins[1].attachments.sleeve.band.vertices.length,20);
  const revision=copy.revision;
  assert.throws(()=>reloaded.dispatch({...adjust,weight:.6}),/顶点 0.*另一根骨/);
  assert.equal(copy.revision,revision);
  reloaded.dispatch({op:'undo'});
  assert.deepEqual(exportFormat(copy,base).data,result);
});
test('X02 · 损坏的网格、越界变形和不能映射的附件轨有具体诊断',()=>{
  const {model,data,options}=meshFixture();
  data.skins[0].attachments.sleeve.band.vertices[1]=99;
  const part=data.animations.swing.attachments.special.sleeve.band;
  part.deform[1].offset=999;part.sequence=[{index:2}];
  const {report}=prepareImport(model,base,data,options);
  assert.ok(report.losses.some(s=>s.includes('sleeve/band')&&s.includes('索引')));
  assert.ok(report.losses.some(s=>s.includes('sequence')));
  assert.ok(report.losses.some(s=>s.includes('缺少已导入的变形网格')));
  assert.equal(model.revision,0);
});
