import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,existsSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {base,archive,reopen} from './test_cubism_channel_fixture.mjs';
import {glance,revisedExpression,sampleGlance} from './test_cubism_conflict_fixture.mjs';
import {readExchangeZip,collectCubism} from './cubism-files.mjs';
import {exportFormat} from './interop.mjs';
import {assetCommand} from './interop-asset.mjs';
import {retouchExpression} from './cubism-curves.mjs';
import {curveValid,sampleTrack} from './value-curve.mjs';

const file=pack=>pack.assets.find(a=>a.role==='expression');
const clip=s=>s.model.animation.clips[0];
const keys=s=>clip(s).tracks.yaw;
const direct=(s,time=.5)=>exportFormat(s.model,'cubism-exp3',{id:'glance',time}).data.Parameters[0];
const near=(a,b,tolerance=1e-10)=>assert.ok(Math.abs(a-b)<tolerance,a+' vs '+b);
function slope(track,i,atEnd=false){
  const [x,y,[a,b,c,d]]=track[i],[t,v]=track[i+1];
  return (v-y)/(t-x)*(atEnd?(1-d)/(1-c):b/a);
}

test('表情外改 · 段内新增键保持两端切线、中点连贯，未选参数和区间外逐刻不变',async()=>{
  const original=glance(),pack=await readExchangeZip(await revisedExpression()),raw=structuredClone(pack);
  const {dest,report}=reopen(pack),before=keys(original),after=keys(dest);
  assert.match(report.clips[0].losses.join(),/ParamAngleX.*0\.5.*插入/);
  assert.deepEqual(after.map(k=>k.slice(0,2)),[[0,.3],[.2,.1],[.5,.4],[.8,.7],[1,.4]]);
  assert.equal(direct(dest).Value,12);
  near(slope(after,1),slope(before,1));
  near(slope(after,2,true),slope(before,1,true));
  near(slope(after,1,true),slope(after,2));
  assert.deepEqual(pack,raw);
  const next=await archive(dest.model,{time:.5}),copy=reopen(next);
  assert.deepEqual(copy.report.clips[0].losses,[]);
  const prior=sampleGlance(original.model),actual=sampleGlance(dest.model);
  assert.deepEqual(actual,sampleGlance(copy.dest.model));
  actual.forEach(({yaw,pitch},i)=>{
    assert.equal(pitch,prior[i].pitch);
    if(i<=48||i>=192)assert.equal(yaw,prior[i].yaw);
  });
  assert.ok(Math.abs(actual[120].yaw-prior[120].yaw)>.06);
  dest.dispatch({op:'undo'});
  assert.equal(dest.model.animation.clips?.length??0,0);
  dest.dispatch({op:'redo'});
  assert.deepEqual(keys(dest),after);
});

test('表情外改 · 已有时刻只更新该键，重新打包后采用最新快照，旧包不推断外改',async()=>{
  const s=glance(),id='glance';
  s.dispatch({op:'motion-key',name:'yaw',clip:id,time:.2,value:.12,curve:[.18,.37,.72,.84]});
  s.dispatch({op:'motion-key',name:'yaw',clip:id,time:.5,value:.7,curve:'linear'});
  const pack=await archive(s.model,{time:.5}),row=file(pack);
  assert.equal(row.data.Parameters[0].Value,21);
  assert.equal(row.data.Snapshot,undefined);
  row.data.Parameters[0].Value=3;
  const {dest,report}=reopen(pack);
  assert.match(report.clips[0].losses.join(),/更新一键/);
  assert.equal(direct(dest).Value,3);
  assert.deepEqual(keys(dest).map(k=>k[0]),keys(s).map(k=>k[0]));
  dest.dispatch({op:'motion-key',name:'yaw',clip:id,time:.5,value:.2});
  const again=await archive(dest.model,{time:.5});
  assert.equal(file(again).snapshot.Parameters.ParamAngleX.Value,6);
  const old=structuredClone(pack);
  delete file(old).snapshot;
  const prior=reopen(old);
  assert.equal(direct(prior.dest).Value,21);
  assert.match(prior.report.clips[0].losses.join(),/旧包.*无法核对/);
  const flat=structuredClone(pack);
  file(flat).timeKeys.ParamAngleX[1][1]=3;
  const shaped=reopen(flat);
  assert.match(shaped.report.clips[0].losses.join(),/另加 1 个键保留弧度/);
  assert.equal(direct(shaped.dest).Value,3);
  assert.ok(Math.abs(sampleTrack(keys(shaped.dest),.36)-.1)>.001);
  const external=await collectCubism({Version:3,FileReferences:{Expressions:[
    {File:'test.exp3.json',TimeKeys:row.timeKeys,Snapshot:row.snapshot}]}},()=>JSON.stringify(row.data));
  assert.equal(external.assets[0].snapshot,undefined);
});

test('表情外改 · 相加改相乘只更换这一行，其他参数的时间键仍可回编',async()=>{
  const pack=await readExchangeZip(await revisedExpression({Value:1.15,Blend:'Multiply'}));
  const {dest,report}=reopen(pack);
  assert.match(report.clips[0].losses.join(),/Add.*Multiply.*静态/);
  assert.deepEqual(direct(dest),{Id:'ParamAngleX',Value:1.15,Blend:'Multiply'});
  assert.deepEqual(keys(dest),[[0,1.15]]);
  assert.deepEqual(clip(dest).tracks.pitch,clip(glance()).tracks.pitch);
  const again=await archive(dest.model);
  assert.equal(file(again).timeKeys.ParamAngleX,undefined);
  assert.equal(file(again).timeKeys.ParamAngleY.length,2);
});

test('表情外改 · 精度冲突、越界和不完整快照保留原时间键，预演说明原因',async()=>{
  const s=glance(),pack=await archive(s.model,{time:.5}),entry=file(pack);
  entry.data.Parameters[1].Value=45;
  const invalid=reopen(pack);
  assert.match(invalid.report.clips[0].losses.join(),/ParamAngleY.*超过.*保留原时间键/);
  assert.deepEqual(clip(invalid.dest).tracks.pitch,clip(s).tracks.pitch);
  entry.snapshot.Time=NaN;
  assert.match(reopen(pack).report.clips[0].losses.join(),/快照记录无效/);
  const fresh=await archive(s.model,{time:.800000001}),dest=base();
  dest.dispatch({op:'param.set',id:'yaw',value:{min:-1,max:1,timePrecision:'float32'}});
  file(fresh).data.Parameters[0].Value=12;
  const collision=reopen(fresh,dest);
  assert.match(collision.report.clips[0].losses.join(),/float32.*重合.*保留原时间键/);
  assert.deepEqual(keys(collision.dest),keys(s));
});

test('表情外改 · 交叉时间柄、同值端点、保持、反向保持和轨道前后',()=>{
  const source=[[0,3,[1,1,0,0]],[1,5,'step']],before=structuredClone(source);
  for(const t of [.125,.275,.5,.75,.9]){
    const changed=retouchExpression(source,t,4.3);
    assert.equal(sampleTrack(changed,t),4.3);
    assert.ok(changed.slice(0,-1).every(k=>Array.isArray(k[2])&&curveValid(k[2])));
  }
  assert.deepEqual(source,before);
  const arc=[[0,1,[.2,.4,.85,.9]],[1,3]];
  for(const time of [.5,1]){
    const moved=retouchExpression(arc,time,1);
    assert.equal(sampleTrack(moved,time),1);
    assert.ok(Math.abs(sampleTrack(moved,time/2)-1)>.001);
  }
  for(const ease of ['linear','step','inverseStep']){
    const changed=retouchExpression([[.1,1,ease],[.9,2]],.5,3);
    assert.equal(changed[0][2],ease);
    assert.equal(changed[1][2],ease);
    assert.equal(sampleTrack(changed,.5),3);
  }
  assert.deepEqual(retouchExpression([[.1,3]],0,1),[[0,1,'linear'],[.1,3]]);
  assert.deepEqual(retouchExpression([[.1,3]],.9,1),[[.1,3],[.9,1]]);
});

test('表情外改 · 严格模式拒写，原始包未改，按提示另存可重新导出修改后的值',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'revise-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const src=join(dir,'source.json'),zip=join(dir,'change.zip'),out=join(dir,'show.json');
  const bytes=Buffer.from(await (await revisedExpression()).arrayBuffer()),strict='{"requireClean":true}';
  writeFileSync(src,JSON.stringify(base().model));writeFileSync(zip,bytes);
  const preview=await assetCommand(['plan',src,zip,strict,'issues','ParamAngleX']);
  assert.equal(preview.ready,false);
  assert.match(preview.rows[0].issue,/0\.5/);
  await assert.rejects(()=>assetCommand(['import',src,zip,out,strict]),e=>e.at==='asset.options.requireClean');
  assert.ok(!existsSync(out));
  await assetCommand(['import',src,zip,out]);
  assert.equal(direct({model:JSON.parse(readFileSync(out,'utf8'))}).Value,12);
  assert.deepEqual(readFileSync(zip),bytes);
});

test('表情外改 · 固定种子的两千条非均匀曲线，起止和插点切线按原方向衔接',()=>{
  let seed=2314517,crossed=0;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const slopes=track=>track.slice(0,-1).map(([t,y,[x1,y1,x2,y2]],i)=>{
    const [end,v]=track[i+1],rate=(v-y)/(end-t);
    return [rate*y1/x1,rate*(1-y2)/(1-x2)];
  });
  const compare=(a,b)=>near(a,b,1e-9*(1+Math.abs(a)));
  for(let i=0;i<2000;i++){
    const curve=[random(),random()*3-1,random(),random()*3-1];
    if(curve[0]>curve[2])crossed++;
    const track=[[.125,-.5,curve],[.875,.62]],time=.125+.75*random(),value=random()*1.3-.65;
    const result=retouchExpression(track,time,value),[before]=slopes(track),after=slopes(result);
    assert.equal(sampleTrack(result,time),value);
    assert.equal(result[0][1],-.5);
    assert.equal(result.at(-1)[1],.62);
    result.forEach(([t,v,c],j)=>assert.ok(Number.isFinite(v)&&curveValid(c)&&(!j||t>result[j-1][0])));
    compare(before[0],after[0][0]);
    compare(before[1],after.at(-1)[1]);
    for(let j=1;j<after.length;j++)compare(after[j-1][1],after[j][0]);
  }
  assert.equal(crossed,1001);
});
