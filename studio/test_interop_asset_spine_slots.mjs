import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync,existsSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pulseScene,pulseFixture,openPulse,slotFrame} from './test_interop_slot_fixture.mjs';
import {exportMixedSpine} from './interop-asset-spine-bake.mjs';
import {prepareImport,exportFormat} from './interop.mjs';
import {blankProject} from './project-settings.mjs';
import {documentSession} from './model.mjs';
import {neighbor32} from './interop-spine-tracks.mjs';
import {assetCommand} from './interop-asset.mjs';

const complete={slots:true,orders:true,deforms:true,tolerance:.0002,snapSteps:true};
const bake=(model,settings=complete)=>exportMixedSpine(model,{animation:'take',bake:settings});

test('Spine 附件 · 从原生 SVG 的两个图层起步，区域尺寸映射即可交接，不依赖外部工程元数据',()=>{
  const art=blankProject('信号灯',96,84),regions={};
  for(const [id,fill] of [['lamp','#786e82'],['lit','#b3fe89']]){
    art.source.svg.push(['circle',{id,cx:'42',cy:'42',r:'16',fill}]);
    regions[id]={width:32,height:32};
  }
  const model=structuredClone(art);
  model.rig.bones=[{id:'base',parent:null,x:42,y:42,angle:0,length:8}];
  model.rig.skins=Object.keys(regions).map(target=>({id:target,target,weights:{base:1}}));
  model.rig.slots=[{id:'signal',active:'lamp',choices:{lamp:'lamp',lit:'lit'}}];
  const row={id:'glow',kind:'slot',target:'signal',channel:'attachment',keys:[[0,'lit'],[.25,null]]};
  const session=documentSession(model);
  session.dispatch({op:'batch',commands:[
    {op:'motion-settings',duration:1,loop:false},
    {op:'motion-clip',id:'blink',duration:.5,tracks:{},propertyTracks:[row]},
    {op:'motion-layer',id:'signal',clip:'blink',start:.125,end:.875,loop:true,fadeIn:.25,fadeOut:.25}
  ]});
  assert.equal(model.interop?.['spine-4.2'],undefined);
  const options={animation:'take',bake:{slots:true,snapSteps:true}};
  assert.throws(()=>exportMixedSpine(model,options),e=>e.at==='asset.options.bake.slots'&&e.hint.includes('regions'));
  const {data}=exportMixedSpine(model,{...options,regions});
  const {command}=prepareImport(art,'spine-4.2',data,{animation:'take'});
  documentSession(art).dispatch(command);
  const source=slotFrame(model),target=slotFrame(art);
  assert.deepEqual([0,.25,.375,.625,.875].map(t=>source(t).signal),['lamp','lit',null,'lit','lamp']);
  for(let i=0;i<=120;i++)assert.deepEqual(target(i/120),source(i/120));
});

test('Spine 附件 · 仅合入修形与绘序时重开丢失动作层换帧，密集末帧还会干扰修形时钟',()=>{
  const {model}=pulseScene(2.5);
  const {slots,...old}=complete;
  const {data,report}=bake(model,old);
  const before=slotFrame(model),after=slotFrame(openPulse(data).model);
  const diff=Array.from({length:601},(_,i)=>i/240).filter(t=>before(t).sleeve!==after(t).sleeve||before(t).badge!==after(t).badge);
  assert.deepEqual([diff.length,diff[0],before(.25).sleeve,after(.25).sleeve],[407,.25,'spark04','spark03']);
  assert.ok(report.losses.some(s=>s.includes('层 spark')&&s.includes('SpineSlot.sleeve')));
  assert.throws(()=>bake(pulseScene().model,old),/单精度时钟无法分离/);
});

function compare(model,other,slots){
  const times=new Set(Array.from({length:721},(_,i)=>i/240));
  for(const {attachment} of Object.values(slots))for(const {time} of attachment)if(time>0&&time<3)
    for(const t of [neighbor32(time,-1),time,neighbor32(time,1)])times.add(t);
  for(const outfit of [false,true]){
    const before=slotFrame(model,outfit),after=slotFrame(other,outfit);
    for(const t of times)assert.deepEqual(after(t),before(t),'主轴 '+t+' 换装 '+outfit);
  }
}

test('Spine 附件 · 编号网格、原生序列、临时隐藏、换装同钟合入，保留源动作与主轴事件',()=>{
  const {model}=pulseScene(),initial=structuredClone(model);
  const {take:base,...originals}=exportFormat(model,'spine-4.2',{animation:'take'}).data.animations;
  const {data,report}=bake(model),{take,...copies}=data.animations;
  assert.deepEqual(model,initial);
  assert.deepEqual(copies,originals);
  assert.deepEqual(take.events,base.events);
  assert.deepEqual(take.events.map(e=>[e.time,e.name,e.int]),[[.375,'hit',3]]);
  const {slotKeys,slotChecks,slotTargets,slotSnapped,slotEarlier,slotMaxShift,maxError}=report.bake;
  assert.equal(slotTargets,2);
  assert.equal(slotKeys,take.slots.sleeve.attachment.length+take.slots.badge.attachment.length);
  assert.ok(slotChecks>slotKeys&&slotSnapped>0&&slotEarlier===0&&slotMaxShift<2.4e-7);
  assert.ok(maxError<complete.tolerance);
  assert.ok(report.losses.some(s=>s.includes('次附件切换')));
  assert.ok(!report.losses.some(s=>s.includes('未合入主轴')));
  const {model:replay}=openPulse(data),view=slotFrame(replay);
  assert.deepEqual(view(.25),{sleeve:'spark04',badge:'mint'});
  assert.deepEqual(view(.625),{sleeve:'spark03',badge:'red'});
  assert.equal(slotFrame(replay,true)(.625).badge,'silver');
  assert.deepEqual(view(.95),{sleeve:null,badge:'mint'});
  assert.deepEqual(view(1),{sleeve:'other',badge:null});
  compare(model,replay,take.slots);
});

test('Spine 附件 · 只合入选定袖口，其他层的缺失可查。导回补键可撤销并再次导出',()=>{
  const {model}=pulseScene();
  const {data,report}=bake(model,{slots:['sleeve'],snapSteps:true});
  assert.equal(report.bake.slotTargets,1);
  assert.equal(report.bake.slotKeys,data.animations.take.slots.sleeve.attachment.length);
  for(const [layer,type] of [['veil','slot badge'],['turn','order'],['spark','deform']])
    assert.ok(report.losses.some(s=>s.includes('层 '+layer)&&s.includes(type)));
  assert.ok(!report.losses.some(s=>s.includes('层 spark')&&s.includes('SpineSlot.sleeve')));
  const {model:replay,session}=openPulse(bake(model).data),initial=structuredClone(replay);
  session.dispatch({op:'property-set',id:'gem',value:{kind:'slot',target:'badge',channel:'attachment',keys:[[.625,'sky']]}});
  const edited=bake(replay,{slots:['badge']});
  assert.ok(edited.report.losses.some(s=>s.includes('同名片段附件')));
  assert.equal(slotFrame(openPulse(edited.data).model)(.625).badge,'sky');
  session.dispatch({op:'undo'});
  for(const key of ['source','rig','pose','animation','interop'])assert.deepEqual(replay[key],initial[key]);
  session.dispatch({op:'redo'});
  assert.equal(slotFrame(replay)(.625).badge,'sky');
});

test('Spine 附件 · 文件级预演与严格拒写，导回按片段查附件键数',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'spine-pulse-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const path=join(dir,'pulse.json'),out=join(dir,'take.spine.json'),art=join(dir,'art.json'),replay=join(dir,'open.json');
  const {model}=pulseScene(),original=JSON.stringify(model),f=pulseFixture();
  writeFileSync(path,original);writeFileSync(art,JSON.stringify(f.model));
  const options=(bake,requireClean=false)=>JSON.stringify({animation:'take',bake,requireClean});
  const plan=bake=>assetCommand(['plan-export',path,'spine',options(bake)]);
  for(const slots of [[],['sleeve','sleeve'],['missing'],'badge',true]){
    const result=await plan({slots});
    assert.equal(result.ready,false);
    assert.equal(result.at,'asset.options.bake.'+(slots===true?'snapSteps':'slots'));
  }
  for(const limit of ['fps','tolerance'])assert.equal((await plan({slots:true,[limit]:12})).at,'asset.options.bake.'+limit);
  const save=clean=>assetCommand(['export',path,'spine',out,options(complete,clean)]);
  await assert.rejects(()=>save(true),e=>e.at==='asset.options.requireClean');
  assert.equal(existsSync(out),false);
  const ready=await plan(complete),result=await save(false);
  assert.ok(ready.ready);assert.equal(result.bytes,ready.bytes);
  await assetCommand(['import',art,out,replay,JSON.stringify({...f.options,animation:'take'})]);
  for(const file of [out,replay]){
    const [take]=(await assetCommand([file,'clips','take'])).rows;
    assert.equal(take.attachmentKeys,ready.bake.slotKeys);
    assert.equal(take.orderKeys,ready.bake.orderKeys);
    assert.ok(take.deformKeys>0);
  }
  assert.equal(readFileSync(path,'utf8'),original);
});
