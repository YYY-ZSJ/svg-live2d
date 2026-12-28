import test from 'node:test';
import assert from 'node:assert/strict';
import {documentSession} from './model.mjs';
import {exportFormat,prepareImport} from './interop.mjs';
import {linkedFixture,importedLinks} from './test_interop_mesh_fixture.mjs';

const fmt='spine-4.2',plain=v=>JSON.parse(JSON.stringify(v));
const read=({data,model,options})=>{
  const plan=prepareImport(model,fmt,data,options);
  documentSession(model).dispatch(plan.command);
  return plan.report;
};

test('三套护腕一份权重，独立轨、继承轨、命中和当前修改可往返',()=>{
  const {model,data,report,session}=importedLinks();
  const [source]=model.rig.skins,[gold,jade]=model.rig.meshLinks;
  assert.deepEqual([report.links,report.meshes,report.outfits,report.deforms,report.losses],[2,3,2,4,[]]);
  assert.equal(model.rig.skins.length,1);
  assert.equal(gold.source,source.id);
  assert.equal(jade.source,source.id);
  assert.equal(gold.ownDeform,true);
  assert.ok(!jade.ownDeform);
  assert.deepEqual(gold.materialToSource,[.5,0,0,.5,0,0]);
  assert.deepEqual(plain(exportFormat(model,fmt).data.skins),data.skins);
  const clip=model.animation.clips[0],own=clip.propertyTracks.find(t=>t.target===gold.id);
  const value=structuredClone(own.keys[1][1]);
  value[1][0]+=2;
  session.dispatch({op:'batch',commands:[
    {op:'skin.weight',id:source.id,vertex:2,bone:'arm',weight:.75},
    {op:'property-key',clip:clip.id,id:own.id,time:.4,value,curve:'linear'}
  ]});
  const result=exportFormat(documentSession(plain(model)).model,fmt);
  assert.equal(result.report.links,2);
  assert.equal(result.data.skins[0].attachments.sleeve.band.vertices[18],.75);
  assert.equal(result.data.animations.swing.attachments.special.sleeve.band.deform[1].vertices[1],4);
  assert.equal(result.data.animations.swing.attachments.jade,undefined);
  assert.equal(result.data.animations.swing.events[0].int,7);
  const second=linkedFixture();
  assert.deepEqual(read({...second,data:plain(result.data)}).losses,[]);
  assert.deepEqual(plain(exportFormat(second.model,fmt).data.skins),plain(result.data.skins));
  session.dispatch({op:'undo'});
  assert.deepEqual(plain(exportFormat(model,fmt).data.skins),data.skins);
});

test('同槽不同名，主网格在后面声明，只有衣装提供的附件不进入默认皮肤',()=>{
  const f=linkedFixture(),{data,options}=f;
  const base=data.skins[0].attachments.sleeve;
  const prior=base.band;
  data.skins[0].attachments.sleeve={band:{type:'linkedmesh',path:'blue',parent:'cloth',skin:'jade'}};
  data.skins[2].attachments.sleeve={cloth:{...prior,path:'jade'}};
  options.skinAttachments.jade.sleeve={cloth:'jade'};
  data.skins[1].attachments.sleeve.band.skin='jade';
  data.skins[1].attachments.sleeve.band.parent='cloth';
  for(const a of [data.animations.swing,data.animations.ripple]){
    a.attachments.jade={sleeve:{cloth:a.attachments.default.sleeve.band}};
    delete a.attachments.default;
  }
  data.animations.step.slots={sleeve:{attachment:[{name:'band'},{time:.5,name:'cloth'},{time:.8,name:null}]}};
  const report=read(f),round=exportFormat(f.model,fmt);
  assert.deepEqual(report.losses,[]);
  assert.equal(round.report.links,2);
  assert.deepEqual(plain(round.data.skins),data.skins);
  assert.deepEqual(round.data.animations.step.slots.sleeve.attachment.map(f=>f.name),['band','cloth',null]);
  assert.equal(f.model.rig.meshLinks[0].source,f.model.rig.skins[0].id);
});

test('无主件、循环、非网格、变形冲突逐项说明，材料映射改变后不导出错误链接',()=>{
  const f=linkedFixture();
  const bad=f.data.skins[1].attachments.sleeve.band;
  bad.skin='special';
  const jade=f.data.skins[2].attachments.sleeve.band;
  jade.parent='absent';
  const report=read(f);
  assert.equal(report.links,0);
  assert.ok(report.losses.some(l=>l.includes('special/sleeve/band')&&l.includes('循环')));
  assert.ok(report.losses.some(l=>l.includes('jade/sleeve/band')&&l.includes('缺少链接主件')));
  const g=linkedFixture();
  delete g.data.skins[1].attachments.sleeve.band.timelines;
  assert.ok(read(g).losses.some(l=>l.includes('继承主件动画')));
  const h=linkedFixture();
  h.data.skins[0].attachments.sleeve.band={width:80,height:40,path:'blue'};
  assert.ok(read(h).losses.some(l=>l.includes('链接来源需要是网格')));
  const {model}=importedLinks();
  model.rig.meshLinks[0].materialToSource[0]=.3;
  assert.ok(exportFormat(model,fmt).report.losses.some(s=>s.includes('材质坐标')));
});

test('拆分后的三套护腕保留点序、原始 UV 和修形，独立修改后能重新导入',()=>{
  const {model,session,data}=importedLinks('swing');
  const [gold,jade]=model.rig.meshLinks;
  for(const {id} of [gold,jade])session.dispatch({op:'meshLink.detach',id});
  const snapshot=structuredClone(model.rig.skins[0]);
  session.dispatch({op:'skin.weight',id:gold.id,bone:'arm',vertex:2,weight:.83});
  assert.deepEqual(model.rig.skins[0],snapshot);
  const out=exportFormat(model,fmt),base=data.skins[0].attachments.sleeve.band;
  const variants=out.data.skins.map(s=>s.attachments.sleeve.band);
  for(const v of variants){
    assert.equal(v.type,'mesh');assert.equal(v.parent,undefined);
    assert.deepEqual(v.uvs,base.uvs);assert.deepEqual(v.triangles,base.triangles);
  }
  assert.deepEqual(variants[0].vertices,variants[2].vertices);
  assert.equal(variants[1].vertices[18],.83);
  assert.equal(out.report.links,0);
  const f=linkedFixture();
  f.data=plain(out.data);
  assert.deepEqual(read(f).losses,[]);
  assert.deepEqual(plain(exportFormat(f.model,fmt).data.skins),plain(out.data.skins));
  for(let i=0;i<3;i++)session.dispatch({op:'undo'});
  assert.deepEqual(plain(exportFormat(model,fmt).data.skins),data.skins);
});
