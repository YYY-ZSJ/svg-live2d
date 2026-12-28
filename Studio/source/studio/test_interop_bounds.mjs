import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {documentSession} from './model.mjs';
import {blankProject} from './project-settings.mjs';
import {prepareImport,exportFormat} from './interop.mjs';
import {createInstance,loadModel} from './web-runtime.mjs';

const source=()=>JSON.parse(fs.readFileSync(new URL('./test_interop_bounds.json',import.meta.url),'utf8'));
function load(data=source()){
  const s=documentSession(blankProject('命中和裁剪',180,150));
  const {command,report}=prepareImport(s.model,'spine-4.2',data,{origin:[47,86]});
  s.dispatch(command);return {s,m:s.model,report};
}

test('X02 · 多骨边界分骨修正、单骨裁剪、挂点和绘序可编辑并保持当前槽序',()=>{
  const {s,m,report}=load();
  assert.deepEqual(report.losses,[]);
  assert.equal(report.bounds,2);
  const box=m.rig.attachments.find(a=>a.kind==='bounds'&&a.weights);
  assert.equal(box.points.length,4);
  assert.ok(box.bindOffsets[0].hinge);
  const row=m.animation.propertyTracks.find(r=>r.target===box.id);
  const value=structuredClone(row.keys.find(k=>k[0]===.4)[1]);
  value[0][2].tip=[-4,7];
  s.dispatch({op:'property-key',id:row.id,time:.4,value});
  const output=exportFormat(m,'spine-4.2');
  assert.ok(output.report.losses.every(e=>e.includes('主时间轴替代')));
  const copy=load(output.data).m;
  const [a,b]=[m,copy].map(x=>createInstance(loadModel(x)));
  for(let i=0;i<=120;i++){
    const dt=i?1/120:0;
    const one=a.update(dt).modeling.attachments,two=b.update(dt).modeling.attachments;
    for(const [id,first] of Object.entries(one)){
      assert.equal(first.active,two[id].active);
      if(first.points)for(const [j,[x,y]] of first.points.entries()){
        const p=two[id].points[j];
        assert.ok(Math.hypot(x-p[0],y-p[1])<1e-6,id+' '+i);
      }
      if(first.targets)assert.deepEqual(first.targets,two[id].targets);
    }
  }
  a.dispose();b.dispose();
  s.dispatch({op:'undo'});s.dispatch({op:'undo'});
  assert.equal(m.rig.attachments,undefined);
  assert.equal(m.source.svg.length,2);
});

test('X02 · 几何附件破损时报告丢弃项，不创建假贴图',()=>{
  const bad=source(),items=bad.skins[0].attachments;
  items.hit.impact.vertices[0]=32;items.end.pin.rotation='invalid';
  const {report,m}=load(bad);
  assert.ok(report.losses.some(t=>t.includes('hit/impact')));
  assert.ok(report.losses.some(t=>t.includes('end/pin')));
  assert.ok(report.losses.some(t=>t.includes('结束槽')));
  assert.equal(m.rig.attachments.length,1);
  assert.equal(m.rig.attachments[0].kind,'bounds');
  assert.equal(m.resources,undefined);
});
