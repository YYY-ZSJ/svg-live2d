import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtempSync,writeFileSync,readFileSync,existsSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {armFixture,armScene,armSpec,openArm,armFrames,directArm} from './test_interop_arm_fixture.mjs';
import {assetCommand} from './interop-asset.mjs';
import {exportMixedSpine} from './interop-asset-spine-bake.mjs';
import {exportFormat} from './interop.mjs';
import {documentSession} from './model.mjs';
import {boneDeviation} from './pose-bake.mjs';

const times=Array.from({length:721},(_,i)=>i/240);

function compare(source,copy){
  const actual=armFrames(copy,times);
  let matrix=0,axes=0,mesh=0;
  for(const [i,{world,vertices}] of source.entries()){
    const a=world.arm,b=actual[i].world.arm;
    matrix=Math.max(matrix,...a.map((v,k)=>Math.abs(v-b[k])));
    axes=Math.max(axes,boneDeviation(a,b,40));
    for(const [id,points] of Object.entries(vertices))for(const [j,[x,y]] of points.entries()){
      const p=actual[i].vertices[id][j];
      mesh=Math.max(mesh,Math.hypot(x-p[0],y-p[1]));
    }
  }
  return {matrix,axes,mesh};
}

test('Spine 骨轨 · 受约束双层护腕保留修形、事件、其余骨和原片段，解算后只在新主轴关闭 IK',()=>{
  const {model}=armScene(),original=structuredClone(model),old=directArm(model);
  const {data,report}=exportMixedSpine(model,armSpec);
  const {take,...clips}=data.animations,{take:previous,...sources}=old.animations;
  assert.deepEqual(clips,sources);
  assert.deepEqual(data.ik,old.ik);
  assert.equal(take.ik.reach[0].mix,0);
  assert.deepEqual(take.attachments,previous.attachments);
  assert.deepEqual(take.events,previous.events);
  for(const [id,key] of [['base','translatex'],['aim','translatey']]){
    assert.deepEqual(take.bones[id],previous.bones[id]);
    assert.equal(take.bones[id][key].length,3);
  }
  const auto=exportMixedSpine(model,{...armSpec,bake:{...armSpec.bake,bones:true}});
  assert.deepEqual(auto.data,data);
  assert.deepEqual(model,original);
  const r=report.bake;
  assert.equal(r.boneTargets,1);
  assert.equal(r.boneDirect,2);
  assert.equal(r.boneMuted,1);
  assert.equal(r.boneKeys,Object.values(take.bones.arm).flat().length);
  assert.ok(r.boneMaxError>0&&r.boneMaxError<.01&&r.boneMatrixError<.005);
  assert.equal(r.boneTarget,'arm');
  assert.ok(report.losses.some(s=>s.includes('世界骨轴')));
  assert.ok(!report.losses.some(s=>s.includes('未合入主轴')));
  const source=armFrames(model,times),direct=compare(source,openArm(old).model);
  assert.ok(direct.axes>16&&direct.mesh>16);
  const doubled=structuredClone(data);delete doubled.animations.take.ik;
  const repeated=compare(source,openArm(doubled).model);
  assert.ok(repeated.axes>13&&repeated.mesh>10);
  const mixed=compare(source,openArm(data).model);
  assert.ok(mixed.axes<.01&&mixed.mesh<.01&&mixed.matrix<.005,JSON.stringify(mixed));
});

test('Spine 骨轨 · 重开后标量键可调，撤销重做后再交接，源片段与静音约束不变',()=>{
  const result=exportMixedSpine(armScene().model,armSpec);
  const model=JSON.parse(JSON.stringify(openArm(result.data).model)),session=documentSession(model);
  const name='Spine.arm.angle',keys=()=>session.model.animation.tracks[name],i=Math.floor(keys().length/2);
  const [time,value]=keys()[i],clips=structuredClone(model.animation.clips);
  const saved=()=>exportFormat(session.model,'spine-4.2').data;
  const current=()=>saved().animations.take.bones.arm.rotate[i];
  assert.ok(Math.abs(value)>1);
  session.dispatch({op:'motion-key',name,time,value:0});
  assert.ok(current().value===0);
  session.dispatch({op:'undo'});
  assert.equal(current().value,-value);
  session.dispatch({op:'redo'});
  const data=saved();
  assert.deepEqual(model.animation.clips,clips);
  assert.equal(data.animations.take.ik.reach[0].mix,0);
  assert.ok(openArm(data).model.animation.tracks[name][i][1]===0);
});

test('Spine 骨轨 · 短预演和写出键数一致，严格模式或未知骨拒写且不改变源工程',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'arm-'));
  t.after(()=>rmSync(dir,{force:true,recursive:true}));
  const src=join(dir,'scene.json'),out=join(dir,'take.spine.json'),art=join(dir,'art.json'),dest=join(dir,'back.json');
  const text=JSON.stringify(armScene().model),f=armFixture();
  writeFileSync(src,text);writeFileSync(art,JSON.stringify(f.model));
  const spec=JSON.stringify(armSpec),strict=JSON.stringify({...armSpec,requireClean:true});
  const preview=await assetCommand(['plan-export',src,'spine',strict]);
  assert.equal(preview.ready,false);
  assert.ok(preview.first[0].issue.includes('世界骨轴'));
  await assert.rejects(()=>assetCommand(['export',src,'spine',out,strict]),e=>e.at==='asset.options.requireClean');
  const unknown=JSON.stringify({bake:{bones:['missing']}});
  await assert.rejects(()=>assetCommand(['export',src,'spine',out,unknown]),e=>e.at==='asset.options.bake.bones'&&e.hint.includes('find'));
  assert.ok(!existsSync(out));
  const saved=await assetCommand(['export',src,'spine',out,spec]);
  assert.equal(saved.bytes,preview.bytes);
  const [clip]=(await assetCommand([out,'clips','take'])).rows;
  assert.equal(clip.bones,3);
  assert.equal(clip.boneKeys,preview.bake.boneKeys+6);
  assert.equal(clip.deformKeys,preview.bake.keys);
  await assetCommand(['import',art,out,dest,JSON.stringify({...f.options,animation:'take'})]);
  const [angle]=(await assetCommand([dest,'params','Spine.arm.angle'])).rows;
  assert.equal(angle.keys,JSON.parse(readFileSync(out,'utf8')).animations.take.bones.arm.rotate.length);
  assert.equal(readFileSync(src,'utf8'),text);
});
