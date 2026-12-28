import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtempSync,writeFileSync,readFileSync,existsSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {lanternScene,tintOptions,slotTint} from './test_interop_tint_fixture.mjs';
import {pulseFixture,openPulse,slotFrame} from './test_interop_slot_fixture.mjs';
import {fired} from './test_interop_event_fixture.mjs';
import {assetCommand} from './interop-asset.mjs';
import {exportMixedSpine} from './interop-asset-spine-bake.mjs';
import {exportFormat} from './interop.mjs';
import {documentSession} from './model.mjs';
import {tintChannels,tintCoefficients} from './slot-tint.mjs';
import {createInstance,loadModel} from './web-runtime.mjs';

const slots=['badge','sleeve'];
const run=model=>exportMixedSpine(model,tintOptions);
const byte=1/255;

function countBad(model,copy){
  const a=slotTint(model),b=slotTint(copy);
  let bad=0;
  for(let i=0;i<=720;i++)for(const id of slots){
    const x=a(i/240,id),y=b(i/240,id);
    if(tintChannels.some(c=>Math.abs(x[c]-y[c])>byte))bad++;
  }
  return bad;
}

test('Spine 双色 · 直接主轴与双层实际混合对照，修形、绘序、原片段及同刻事件不变',()=>{
  const {model}=lanternScene(),original=structuredClone(model);
  const old=structuredClone(model);
  old.animation.layers=old.animation.layers.filter(l=>!['dusk-in','reflection'].includes(l.id));
  const prior=run(old).data,direct=openPulse(prior).model;
  assert.equal(countBad(model,direct),1401);
  assert.equal(slotTint(direct)(.5625,'badge').alpha,237/255);
  const {data,report}=run(model),round=openPulse(data).model;
  const {take,...clips}=data.animations,{take:previous,...source}=prior.animations;
  assert.deepEqual(clips,source);
  assert.deepEqual(take.events,previous.events);
  assert.deepEqual(take.drawOrder,previous.drawOrder);
  assert.deepEqual(model,original);
  assert.equal(fired(round).length,34);
  assert.equal(countBad(model,round),0);
  assert.equal(slotTint(round)(.5625,'badge').alpha,0);
  assert.equal(report.bake.tintTargets,2);
  assert.ok(!report.losses.some(s=>s.includes('未合入主轴')));
  assert.ok(report.losses.some(s=>s.includes('sRGB')));
  assert.ok(report.bake.tintMaxError<=byte&&report.bake.alphaMaxError<=1/1024);
  let keys=0;
  for(const id of slots){
    const out=take.slots[id];
    assert.deepEqual(out.attachment,previous.slots[id].attachment);
    assert.ok(out.alpha.length&&out.rgb2.length);
    keys+=out.alpha.length+out.rgb2.length;
  }
  assert.equal(report.bake.tintKeys,keys);
});

test('Spine 双色 · 原生播放器切装、换序和隐藏前后的 sRGB 灰度着色',()=>{
  const {model}=lanternScene(),copy=openPulse(run(model).data).model;
  const a=createInstance(loadModel(model)),b=createInstance(loadModel(copy));
  try{
    for(const special of [false,true]){
      const worn=special?['SpineOutfit.special']:[];
      a.wear(worn);b.wear(worn);
      const before=slotFrame(model,special),after=slotFrame(copy,special);
      const times=[1.4,.375,0,.333,1.125,1,.875,.75,.8125,1.1875,.5625,1.6875,2.25,3];
      for(const t of times){
        const first=a.seek(t).modeling,second=b.seek(t).modeling,visible=before(t);
        assert.deepEqual(after(t),visible);
        for(const target of Object.values(visible))if(target){
          const u=first.slotTints[target]??tintCoefficients(),v=second.slotTints[target]??tintCoefficients();
          for(const texel of [0,.25,.5,.75,1])for(let j=0;j<3;j++){
            const apply=q=>texel*q[j]+q[j+3];
            assert.ok(Math.abs(apply(u)-apply(v))<=byte,target+' @ '+t);
          }
          assert.ok(Math.abs(u[6]-v[6])<=1/1024);
        }
      }
    }
  }finally{a.dispose();b.dispose();}
});

test('Spine 双色 · 局部选择不合入其余颜色，导回改暗端单键、撤销与再次打开',()=>{
  const {model}=lanternScene(),subset=exportMixedSpine(model,{animation:'take',bake:{slots:['badge'],snapSteps:true}});
  assert.equal(subset.report.bake.tintTargets,1);
  assert.ok(!subset.data.animations.take.slots.sleeve?.rgb2);
  assert.ok(subset.report.losses.some(s=>s.includes('tint sleeve')));
  const {data}=run(model),round=openPulse(data).model,session=documentSession(JSON.parse(JSON.stringify(round)));
  const value=()=>slotTint(session.model)(.375,'badge').darkR;
  const previous=value(),source=structuredClone(session.model.animation.clips);
  session.dispatch({op:'property-key',id:'SpineTint.badge.darkR',time:.375,value:0});
  const rewritten=exportFormat(session.model,'spine-4.2');
  assert.ok(rewritten.report.losses.some(s=>s.includes('同名片段槽位色键')));
  assert.equal(slotTint(openPulse(rewritten.data).model)(.375,'badge').darkR,0);
  assert.deepEqual(session.model.animation.clips,source);
  session.dispatch({op:'undo'});
  assert.equal(value(),previous);
  session.dispatch({op:'redo'});
  assert.equal(value(),0);
});

test('Spine 双色 · asset 预演与短查询色键数量，严格模式不落盘，保存回读仍可编辑',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'tint-'));
  t.after(()=>rmSync(dir,{force:true,recursive:true}));
  const src=join(dir,'scene.json'),out=join(dir,'take.spine.json'),art=join(dir,'art.json'),dest=join(dir,'back.json');
  const text=JSON.stringify(lanternScene().model),f=pulseFixture();
  writeFileSync(src,text);writeFileSync(art,JSON.stringify(f.model));
  const spec=clean=>JSON.stringify({...tintOptions,requireClean:clean});
  const sourceTints=await assetCommand([src,'sequences','dusk']);
  assert.deepEqual(sourceTints.rows.map(r=>r.slot),['badge','sleeve']);
  assert.ok(sourceTints.rows.every(r=>r.tintValues>0&&!r.attachmentKeys));
  const preview=await assetCommand(['plan-export',src,'spine',spec(true)]);
  assert.equal(preview.ready,false);
  assert.ok(preview.first[0].issue.includes('sRGB'));
  await assert.rejects(()=>assetCommand(['export',src,'spine',out,spec(true)]),e=>e.at==='asset.options.requireClean');
  assert.ok(!existsSync(out));
  const saved=await assetCommand(['export',src,'spine',out,spec(false)]);
  assert.equal(saved.bytes,preview.bytes);
  assert.equal((await assetCommand([out,'clips','take'])).rows[0].tintKeys,preview.bake.tintKeys);
  const selected=await assetCommand([out,'sequences','take']);
  assert.equal(selected.rows.reduce((n,r)=>n+r.tintKeys,0),preview.bake.tintKeys);
  await assetCommand(['import',art,out,dest,JSON.stringify({...f.options,animation:'take'})]);
  const [clip]=(await assetCommand([dest,'clips','take'])).rows;
  assert.ok(clip.tintValues>preview.bake.tintKeys&&clip.events===34);
  assert.equal(readFileSync(src,'utf8'),text);
});
