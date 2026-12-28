import test from 'node:test';
import assert from 'node:assert/strict';
import {documentSession} from './model.mjs';
import {exportFormat,prepareImport} from './interop.mjs';
import {importedLinks,importedMesh,linkedFixture,meshFixture} from './test_interop_mesh_fixture.mjs';
import {nativeMesh,subdivide} from './interop-reader-refine.mjs';

const fmt='spine-4.2';
function reopen(model,fixture){
  const before=structuredClone(model),out=exportFormat(model,fmt);
  assert.deepEqual(model,before);
  assert.ok(out.report.losses.every(t=>t.includes('外部图集')),out.report.losses.join(' '));
  const {model:result,options}=fixture();
  const {command,report}=prepareImport(result,fmt,JSON.parse(JSON.stringify(out.data)),options);
  assert.deepEqual(report.losses,[]);
  documentSession(result).dispatch(command);
  return documentSession(JSON.parse(JSON.stringify(result))).model;
}
function compare(source,result){
  for(const [n,a] of source.rig.skins.entries()){
    const b=result.rig.skins[n];
    const ids=[a.id,...(source.rig.meshLinks??[]).filter(l=>l.ownDeform&&l.source===a.id).map(l=>l.id)];
    const order=a.mesh.vertices.map(([x,y])=>b.mesh.vertices.findIndex(([u,v])=>Math.hypot(x-u,y-v)<1e-9));
    assert.equal(new Set(order).size,b.mesh.vertices.length);
    assert.ok(!order.includes(-1));
    for(const id of ids)for(const [c,clip] of source.animation.clips.entries()){
      const from=nativeMesh(source,clip,a,id),to=nativeMesh(result,result.animation.clips[c],b,id);
      for(const t of [0,.17,Math.fround(.4),.455,.75,1]){
        const points=to(t);
        for(const [i,[x,y]] of from(t).entries()){
          const [u,v]=points[order[i]],error=Math.hypot(x-u,y-v);
          assert.ok(error<1e-7,id+' '+clip.label+' at '+t+' vertex '+i+' drift '+error);
        }
      }
    }
  }
}
test('X02 · 递归细分和非对齐加密回写后，主件与独立链接件的 Deform 保持不动',()=>{
  const {model}=importedLinks();
  subdivide(model,true);
  assert.equal(model.rig.skins[0].mesh.vertices.length,29);
  compare(model,reopen(model,linkedFixture));
});
test('X02 · 刚性与加权网格连续细分保留分骨绑定，释放一个点后独立修形可导回',()=>{
  const {model}=importedMesh();
  subdivide(model);
  compare(model,reopen(model,meshFixture));
  const clip=model.animation.clips[0],row=clip.propertyTracks[0],value=structuredClone(row.keys[1][1]);
  value[4]=[5,-4,{base:[1,1],arm:[2,4]}];
  documentSession(model).dispatch({op:'property-key',id:row.id,clip:clip.id,time:.4,value,vertex:4});
  assert.deepEqual(model.rig.skins[0].mesh.refinements.map(r=>r.vertex),[5]);
  compare(model,reopen(model,meshFixture));
});
