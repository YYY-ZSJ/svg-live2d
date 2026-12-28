import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,existsSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {base,archive,reopen,response} from './test_cubism_channel_fixture.mjs';
import {earringPair,revisedPhysics} from './test_cubism_conflict_fixture.mjs';
import {collectCubism,readExchangeZip} from './cubism-files.mjs';
import {prepareImport,exportFormat} from './interop.mjs';
import {queryAsset} from './interop-asset-query.mjs';
import {assetCommand} from './interop-asset.mjs';
import {documentSession} from './model.mjs';
import {createInstance,loadModel} from './web-runtime.mjs';

const physics=pack=>pack.assets.find(a=>a.role==='physics').data;
const query=(data,...args)=>queryAsset('',{format:'cubism-model3',data},args);
const channels=['yaw','pitch','swing','charm'];
const sample=model=>response(model,channels);
const apply={physics3:['Ring']};

function checkPlayback(model,expected){
  const s=documentSession(structuredClone(model));
  s.dispatch({op:'motion-settings',duration:2,loop:false});
  s.dispatch({op:'motion-layer',id:'lead',clip:'turn',start:0,end:2});
  const loaded=loadModel(s.model);
  for(const physicsClock of ['timeline','live']){
    const actor=createInstance(loaded,{physicsClock});
    try{
      for(const [i,row] of expected.entries()){
        const {pose}=physicsClock==='timeline'?actor.seek(i/240):actor.update(i?1/240:0);
        channels.forEach((id,k)=>assert.ok(Math.abs(pose[id]-row[k])<1e-10,id+' '+physicsClock+' '+i));
      }
    }finally{actor.dispose();}
  }
}

test('外改物理 · 保留原生或按组采用，未选摆链逐刻一致，撤销重做、再编辑和二次打包',async()=>{
  const model=earringPair().model,pack=await readExchangeZip(await revisedPhysics()),original=structuredClone(pack);
  const [info]=query(pack,'issues','Ring').rows;
  assert.equal(info.changes,1);
  assert.match(info.issue,/Output\[0\]\.Scale 48→12.*swing.*保留原生.*physics3/);
  const keep=reopen(pack);
  assert.deepEqual(keep.dest.model.rig.pendulums,model.rig.pendulums);
  assert.deepEqual(keep.report.physics.losses,[info.issue]);
  const {dest,report}=reopen(pack,base(),apply);
  assert.deepEqual(report.physics.chains.map(c=>c.source),['physics3','native']);
  assert.match(report.physics.losses.join(),/Ring.*整组.*近似/);
  assert.deepEqual(dest.model.rig.pendulums[1],model.rig.pendulums[1]);
  const prior=sample(model),changed=sample(dest.model);
  assert.equal(changed.length,481);
  assert.ok(Math.max(...prior.map(p=>p[2]))>1);
  assert.ok(Math.max(...prior.map(p=>Math.abs(p[3])))>1.9);
  changed.forEach(([yaw,pitch,swing,charm],i)=>{
    const [a,b,c,d]=prior[i];
    assert.deepEqual([yaw,pitch,charm],[a,b,d]);
    assert.ok(Math.abs(swing-c/4)<1e-10);
  });
  assert.deepEqual(pack,original);
  dest.dispatch({op:'undo'});
  assert.equal(dest.model.rig.pendulums,undefined);
  dest.dispatch({op:'redo'});
  assert.deepEqual(sample(dest.model),changed);
  const again=await archive(dest.model);
  assert.equal(query(again).issues,0);
  const replay=reopen(again).dest.model;
  assert.deepEqual(sample(replay),changed);
  checkPlayback(dest.model,changed);
  checkPlayback(replay,changed);
  const value=structuredClone(dest.model.rig.pendulums[0]);
  value.segments[0].outputs[0].gain*=2;
  dest.dispatch({op:'pendulum.set',value});
  const edited=sample(dest.model);
  assert.notDeepEqual(edited,changed);
  assert.deepEqual(sample(reopen(await archive(dest.model)).dest.model),edited);
});

test('外改物理 · 按组 ID 核对，字段顺序、组序与字典标签无关，全局帧率及风影响各个可转换组',async()=>{
  const model=earringPair().model,pack=await archive(model),standard=physics(pack);
  assert.deepEqual(standard,exportFormat(model,'cubism-physics3').data);
  assert.equal(standard.PhysicsSnapshot,undefined);
  standard.PhysicsSettings.reverse();
  standard.PhysicsSettings[0]=Object.fromEntries(Object.entries(standard.PhysicsSettings[0]).reverse());
  standard.Meta.PhysicsDictionary[0].Name='新译名';
  assert.equal(query(pack).issues,0);
  standard.Meta.Fps=60;
  assert.deepEqual(query(pack,'issues','Meta.Fps').rows.map(r=>r.chain),['Ring','Charm']);
  standard.Meta.EffectiveForces.Wind.X=.002;
  const issues=query(pack,'issues').rows;
  assert.deepEqual(issues.map(r=>r.changes),[2,2]);
  const one=reopen(pack,base(),apply);
  const [first,second]=one.dest.model.rig.pendulums;
  assert.equal(first.wind[0],1.8);
  assert.notEqual(first.segments[0].damping,model.rig.pendulums[0].segments[0].damping);
  assert.deepEqual(second,model.rig.pendulums[1]);
  const both=reopen(pack,base(),{physics3:['Charm','Ring'],prefix:'copy_'});
  assert.deepEqual(both.dest.model.rig.pendulums.map(c=>c.id),['copy_Ring','copy_Charm']);
  assert.equal(both.report.physics.native,undefined);
  assert.match(both.report.physics.approximation,/小角度/);
});

test('外改物理 · 旧包无快照、无效快照和标准清单不猜测对应，独立文件仍可读',async()=>{
  const pack=await archive(earringPair().model),data=physics(pack);
  const external=await collectCubism({Version:3,FileReferences:{Physics:'setting.physics3.json'},
    PhysicsSnapshot:pack.physicsSnapshot,Pendulums:pack.pendulums},()=>JSON.stringify(data));
  assert.equal(external.physicsSnapshot,undefined);
  assert.match(external.losses.join(),/PhysicsSnapshot/);
  assert.throws(()=>reopen(external,base(),apply),/同时包含/);
  assert.throws(()=>prepareImport(base().model,'cubism-physics3',data,apply),/按组选择/);
  pack.physicsSnapshot=null;
  assert.match(query(pack,'issues').rows[0].issue,/快照无效/);
  delete pack.physicsSnapshot;
  assert.match(reopen(pack).report.physics.losses.join(),/旧包.*无法核对/);
  assert.throws(()=>reopen(pack,base(),apply),/旧包/);
  delete pack.pendulums;
  assert.equal(query(pack).issues,0);
  assert.match(reopen(pack).report.physics.approximation,/小角度/);
});

test('外改物理 · 标准组与原生组共用显式反向映射和目标量程',async()=>{
  const prior=sample(earringPair().model),pack=await readExchangeZip(await revisedPhysics());
  const map={ParamAngleX:{target:'look',source:[-30,30],invert:true},
    ParamEarring:{target:'ring',source:[-80,80],invert:true}};
  const {dest}=reopen(pack,base({look:1,ring:40}),{...apply,map});
  const actual=response(dest.model,['look','pitch','ring','charm']);
  for(const [i,[yaw,pitch,swing,charm]] of prior.entries()){
    // 12 / 48 of the old gain, half the output range, reversed target.
    const [turn,tilt,small,untouched]=actual[i];
    assert.equal(yaw+turn,0);
    assert.equal(small+swing/8,0);
    assert.deepEqual([pitch,charm],[tilt,untouched]);
  }
});

test('外改物理 · 增删、重名、无效选择、反馈和输出冲突均不能误换未选链',async()=>{
  const pack=await archive(earringPair().model);
  for(const physics3 of [[],{},['Ring','Ring'],['missing'],['Ring'],[false]])
    assert.throws(()=>reopen(pack,base(),{physics3}),{at:'asset.options.physics3'});
  const rows=physics(pack).PhysicsSettings;
  rows[0].Id='Renamed';
  assert.match(query(pack,'issues','Ring').rows[0].issue,/已删组/);
  assert.match(query(pack,'issues','Renamed').rows[0].issue,/新增组/);
  assert.deepEqual(reopen(pack).dest.model.rig.pendulums.map(c=>c.id),['Ring','Charm']);
  assert.throws(()=>reopen(pack,base(),apply),/没有可单独采用/);
  rows[0].Id='Ring';
  rows.push(rows[0]);
  assert.match(query(pack,'issues').rows[0].issue,/重名/);
  assert.throws(()=>reopen(pack,base(),apply),/同名/);
  rows.pop();
  rows[0].Output[0].Scale=12;
  physics(pack).Meta.Fps=-1;
  assert.throws(()=>reopen(pack,base(),apply),/Fps/);
  physics(pack).Meta.Fps=30;
  const forces=physics(pack).Meta.EffectiveForces;
  forces.Wind.X=null;
  assert.throws(()=>reopen(pack,base(),apply),/Wind/);
  forces.Wind.X=0;
  forces.Gravity.Y=1;
  assert.match(reopen(pack,base(),apply).report.physics.losses.join(),/反向.*重力/);
  forces.Gravity.Y=-1;
  for(const id of ['unknown','yaw','charm']){
    const dest=base(),before=structuredClone(dest.model);
    rows[0].Output[0].Destination.Id=id;
    assert.throws(()=>reopen(pack,dest,apply),/未建立摆链/);
    assert.deepEqual(dest.model,before);
  }
});

test('外改物理 · 真实迁移 ZIP 预演定位、严格拒写、按组另存、重开及原件不变',async()=>{
  const tmp=mkdtempSync(join(tmpdir(),'physics-edit-'));
  const art=join(tmp,'blank.json'),path=join(tmp,'change.zip'),out=join(tmp,'accepted.json');
  const raw=Buffer.from(await (await revisedPhysics()).arrayBuffer());
  try{
    writeFileSync(art,JSON.stringify(base().model));
    writeFileSync(path,raw);
    assert.equal((await assetCommand([path])).issues,1);
    assert.equal((await assetCommand([path,'issues','swing'])).matched,1);
    for(const options of [{requireClean:true},{...apply,requireClean:true},{physics3:['Charm']}]){
      const config=JSON.stringify(options);
      const plan=await assetCommand(['plan',art,path,config,'issues']);
      assert.equal(plan.ready,false);
      assert.equal(plan.issues,1);
      await assert.rejects(assetCommand(['import',art,path,out,config]),/未写文件|没有可单独采用/);
      assert.equal(existsSync(out),false);
    }
    const config=JSON.stringify(apply);
    const plan=await assetCommand(['plan',art,path,config,'issues']);
    assert.equal(plan.ready,true);
    assert.match(plan.rows[0].issue,/小角度近似/);
    const receipt=await assetCommand(['import',art,path,out,config]);
    assert.equal(receipt.verified,'studio');
    assert.equal(receipt.issues,1);
    const saved=documentSession(JSON.parse(readFileSync(out,'utf8')));
    const standard=exportFormat(saved.model,'cubism-physics3').data;
    assert.equal(standard.PhysicsSettings[0].Output[0].Scale,12);
    saved.dispatch({op:'undo'});
    assert.equal(saved.model.rig.pendulums,undefined);
    saved.dispatch({op:'redo'});
    assert.deepEqual(saved.model.rig.pendulums[1],earringPair().model.rig.pendulums[1]);
    assert.deepEqual(readFileSync(path),raw);
  }finally{rmSync(tmp,{recursive:true,force:true});}
});
