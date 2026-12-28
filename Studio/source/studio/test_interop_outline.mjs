import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {blankProject} from './project-settings.mjs';
import {documentSession,sample} from './model.mjs';
import {animatedSkeleton} from './animated-skeleton.mjs';
import {propertiesAt} from './property-tracks.mjs';
import {bindOutline} from './outline-forms.mjs';
import {pathSegments} from './path-data.mjs';
import {exportFormat,prepareImport} from './interop.mjs';
import {exportAssets} from './cubism-assets.mjs';
import {exportMixedMotion} from './interop-asset-bake.mjs';
import {assetCommand} from './interop-asset.mjs';
import {earring} from './test_cubism_channel_fixture.mjs';
import {belt} from './test_interop_arm_fixture.mjs';
import {eyebrow,linked,ink,bend,browPath} from './test_interop_outline_fixture.mjs';

const cuts=report=>report.losses.filter(v=>v.includes('轮廓'));
function frame(model){
  const solve=animatedSkeleton(model);
  return t=>solve(sample(model,t),propertiesAt(model,t)).world.get('root');
}

test('升眉同时改变骨角与路径。Spine 保留 65 刻矩阵，缺失的控制点绑定必须点名',()=>{
  const s=eyebrow(),m=s.model,before=structuredClone(m);
  const {data,report}=exportFormat(m,'spine-4.2');
  assert.deepEqual(m,before);
  assert.equal(report.losses.length,1);
  assert.match(report.losses[0],/轮廓 ink .*rise/);
  const target=documentSession(blankProject('copy',100,100));
  target.dispatch(prepareImport(target.model,'spine-4.2',data,{animation:'lift'}).command);
  assert.ok(!target.model.rig.outlines?.length);
  s.dispatch({op:'motion-layer',id:'play',clip:'lift'});
  const input=documentSession(JSON.parse(JSON.stringify(m))).model;
  const original=frame(input),reopen=frame(target.model),draw=bindOutline(browPath,input.rig.outlines);
  for(let i=0;i<=64;i++){
    const t=i/64,a=original(t),b=reopen(t);
    assert.ok(a.every((v,j)=>Math.abs(v-b[j])<1e-9),String(t));
    assert.equal(pathSegments(draw(sample(input,t)))[1].c1[1],11-8*t);
  }
  const path=exportFormat(belt(true),'spine-4.2');
  assert.equal(path.data.skins[0].attachments.rail.r.type,'path');
  assert.ok(path.data.animations.slide.attachments.default.rail.r.deform.length);
  assert.deepEqual(path.report.losses,[]);
});

test('单片段按选择过滤。重命名跟随当前参数，外部显式映射保持不变，撤销复原',()=>{
  const s=eyebrow(),m=s.model;
  s.dispatch({op:'param.rename',map:{rise:'抬眉'}});
  for(const type of ['motion3','exp3','cdi3','bindings']){
    const format='cubism-'+type,opt={id:'lift',map:{抬眉:'ParamBrow'}};
    const {report,data}=exportFormat(m,format,opt);
    assert.match(cuts(report)[0],/ink .*抬眉/);
    if(type==='motion3'||type==='exp3'){
      assert.equal((data.Curves??data.Parameters)[0].Id,'ParamBrow');
      assert.deepEqual(cuts(exportFormat(m,format,{id:'away'}).report),[]);
    }
  }
  s.dispatch({op:'undo'});
  assert.match(cuts(exportFormat(m,'cubism-motion3',{id:'lift'}).report)[0],/ink .*rise/);
  s.dispatch({op:'motion-clip',id:'hold',duration:1,tracks:{rise:[[0,.8]]}});
  const preset=exportFormat(m,'cubism-exp3',{id:'hold'});
  assert.equal(preset.report.losses.length,1);
  assert.match(preset.report.losses[0],/ink .*rise/);
  assert.equal(preset.data.Parameters[0].Value,.8);
});

test('双轴关键形在整模报告双轴，单片段只列涉及的参数',()=>{
  const m=eyebrow().model,form=m.rig.outlines[0];
  form.axes.push({parameter:'look',keys:[0,1]});
  form.keys[0].at.push(1);
  documentSession(m);
  const all=cuts(exportFormat(m,'spine-4.2').report);
  assert.equal(all.length,2);
  for(const [id,parameter] of [['lift','rise'],['away','look']]){
    const from=cuts(exportFormat(m,'cubism-motion3',{id}).report);
    assert.deepEqual(from,all.filter(row=>row.includes(parameter)));
    assert.equal(from.length,1);
  }
});

test('联动参数、控制骨与参数滑块，混合临时动作和原工程同名 mixed 仍能追踪',()=>{
  for(const bone of [false,true]){
    const s=linked(bone),m=s.model,before=structuredClone(m);
    const opt={bake:{channels:['look'],fps:10}};
    const mixed=exportMixedMotion(m,opt),direct=exportFormat(m,'cubism-motion3',{id:'away'});
    assert.equal(mixed.data.Curves[0].Id,'look');
    assert.equal(sample(m,.625).rise,.625);
    for(const {report} of [mixed,direct])assert.match(cuts(report)[0],/ink .*rise.*look/);
    assert.deepEqual(m,before);
    s.dispatch({op:'slider.set',value:{...m.rig.sliders[0],mix:0}});
    assert.equal(sample(m,.625).rise,0);
    assert.deepEqual(cuts(exportFormat(m,'cubism-motion3',{id:'away'}).report),[]);
  }
});

test('摆链输出和部件跟随项能定位，ZIP 只在整模记一次，不重复标记内部预设',async()=>{
  const s=ink(earring().model),m=s.model;
  bend(s,'swing');
  bend(s,'pitch');
  s.dispatch({op:'param.rename',map:{swing:'坠子',yaw:'转头'}});
  const physical=cuts(exportFormat(m,'cubism-physics3').report);
  assert.equal(physical.length,1);
  assert.match(physical[0],/ink .*坠子/);
  assert.match(cuts(exportFormat(m,'cubism-motion3',{id:'turn'}).report)[0],/ink .*坠子.*转头/);
  const b=eyebrow();
  b.dispatch({op:'param.set',id:'other',value:{min:0,max:1,default:0}});
  b.dispatch({op:'partSwitch.set',value:{id:'eye',fade:.2,members:[{parameter:'other',links:['rise']},{parameter:'look'}]}});
  assert.match(cuts(exportFormat(b.model,'cubism-pose3').report)[0],/ink .*rise/);
  for(const model of [m,b.model]){
    const {report}=await exportAssets(model);
    assert.equal(cuts(report.display).length,model.rig.outlines.length);
    for(const r of [report,report.pose,report.physics,...report.clips].filter(Boolean))assert.deepEqual(cuts(r),[]);
  }
});

test('asset 严格预演与实际拒写一致，不改原稿，允许明确选择的无关通道',async t=>{
  const dir=fs.mkdtempSync(join(tmpdir(),'asset-outline-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const path=join(dir,'ink.json'),original=JSON.stringify(eyebrow().model);
  fs.writeFileSync(path,original);
  for(const format of ['spine','motion3','zip']){
    const opt=JSON.stringify({requireClean:true,...format==='motion3'&&{id:'lift'}});
    const out=join(dir,'strict.'+format);
    const plan=await assetCommand(['plan-export',path,format,opt,'issues','ink']);
    assert.equal(plan.ready,false);
    assert.equal(plan.matched,1);
    assert.match(plan.rows[0].issue,/ink .*rise/);
    await assert.rejects(assetCommand(['export',path,format,out,opt]),{at:'asset.options.requireClean'});
    assert.ok(!fs.existsSync(out));
  }
  const dst=join(dir,'look.motion3.json');
  const clean=await assetCommand(['export',path,'motion3',dst,'{"id":"away","requireClean":true}']);
  assert.equal(clean.issues,0);
  assert.equal(JSON.parse(fs.readFileSync(dst)).Curves[0].Id,'look');
  assert.equal(fs.readFileSync(path,'utf8'),original);
});
