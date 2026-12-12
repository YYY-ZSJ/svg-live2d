import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {prepareImport,exportFormat} from './interop.mjs';
import {makeSkeleton} from './skeleton.mjs';
import {svgStructure} from './structure-svg.mjs';
import {sourceFingerprint} from './source-identity.mjs';

const cli=fileURLToPath(new URL('./cli.mjs',import.meta.url));
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const uri='palette.svg';
const palette=color=>Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"><rect width="4" height="4" fill="'+color+'"/></svg>').toString('base64');
const resource=color=>({op:'resource-set',uri,mime:'image/svg+xml',data:palette(color)});

function invoke(args,command,expectedError) {
  const result=spawnSync(process.execPath,[cli,...args],{encoding:'utf8',input:command===undefined?undefined:JSON.stringify(command)});
  if(result.error)throw result.error;
  if(expectedError){
    assert.notEqual(result.status,0,args.join(' '));
    assert.match(result.stderr,expectedError);
    return;
  }
  assert.equal(result.status,0,result.stderr);
  return JSON.parse(result.stdout);
}
function apply(file,command,error) {return invoke(['apply',file,'-'],command,error);}
const fingerprint=file=>invoke(['fingerprint',file]).sha256;

function createProject(t) {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'svg-project-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const file=path.join(root,'角色.json');
  assert.deepEqual(invoke(['new',file,'原始角色','144','96']).view,[0,0,144,96]);
  apply(file,{op:'batch',commands:[
    {op:'create',tag:'path',id:'hair',attrs:{d:'M12 16Q18 21 22 41'}},
    {op:'create',tag:'image',id:'swatch',attrs:{width:'4',height:'4'}},
    resource('red'),{op:'resource-attach',id:'swatch',uri},
    {op:'param.set',id:'lean',value:{min:2,max:12,default:7,label:'倾斜',unit:'°'},initial:8},
    {op:'skeleton.set',value:{id:'arm',x:0,y:0,angle:0,length:8,drivers:{angle:[{parameter:'lean',gain:2}]}}},
    {op:'motion-clip',id:'rise',duration:1,tracks:{lean:[[0,7,'linear'],[1,9]]}},
    {op:'motion-layer',id:'mix',clip:'rise',start:0,end:1,mode:'add',weight:1}
  ]});
  return {root,file};
}

test('reopening and reanalyzing a saved project preserves its bytes and recovery copy',t=>{
  const {file}=createProject(t),scan={op:'structure.analyze'};
  const result=apply(file,scan);
  const saved=fs.readFileSync(file),backup=fs.readFileSync(file+'.bak');
  assert.notDeepEqual(saved,backup);
  assert.deepEqual(apply(file,scan),result);
  assert.deepEqual(fs.readFileSync(file),saved);
  assert.deepEqual(fs.readFileSync(file+'.bak'),backup);
  invoke(['undo',file]);
  assert.equal(read(file).structure,undefined);
  invoke(['redo',file]);
  assert.deepEqual(read(file).structure,JSON.parse(saved).structure);
});

function externalDraft(project){
  const data={Version:3,Parameters:[{Id:'lean',GroupId:'',Name:'摆动'},{Id:'lift',GroupId:'',Name:'抬起'}],Parts:[],ParameterGroups:[]};
  const ranges={parameters:{lift:{min:2,max:10,default:6,unit:'°'}}};
  return {data,...prepareImport(project,'cubism-cdi3',data,ranges)};
}

test('blank project, reversible document settings and failed atomic edits survive separate CLI processes',t=>{
  const {file}=createProject(t),initial=fs.readFileSync(file);
  invoke(['new',file,'重名','10','10'],undefined,/EEXIST|exists/);
  assert.deepEqual(fs.readFileSync(file),initial);
  const prior=fingerprint(file),settings={op:'project.set',title:'近景',view:[3,5,80,60]};
  apply(file,settings);
  const changed=read(file),changedPrint=fingerprint(file);
  assert.deepEqual(invoke(['info',file]).view,settings.view);
  assert.equal(changed.title,settings.title);
  assert.equal(changed.source.svg[1].viewBox,'0 0 144 96');
  assert.notEqual(changedPrint,prior);
  invoke(['undo',file]);
  assert.equal(fingerprint(file),prior);
  assert.equal(read(file).title,'原始角色');
  invoke(['redo',file]);
  assert.equal(fingerprint(file),changedPrint);
  assert.deepEqual(read(file).source,changed.source);
  const bytes=fs.readFileSync(file);
  apply(file,{op:'batch',commands:[{op:'project.set',title:'临时名'},{op:'project.set',view:[0,0,0,1]}]},/画幅/);
  assert.deepEqual(fs.readFileSync(file),bytes);
});

test('same-revision candidates reject divergent SVG, camera or replacements of an in-use managed resource',t=>{
  const {root,file}=createProject(t);
  function fork(name,cmd) {
    const target=path.join(root,name+'.json');
    fs.copyFileSync(file,target);
    apply(target,cmd);
    return target;
  }
  const original=fork('A',{op:'project.set',title:'登记分支'}), project=read(original);
  const {command}=externalDraft(project), candidate={op:'structure.import',value:svgStructure(project)};
  assert.equal(command.expectSourceFingerprint,fingerprint(original));
  assert.equal(command.expectSourceFingerprint,fingerprint(file));
  assert.equal(command.expectRevision,project.revision);
  assert.equal(project.source.sha256,null);
  const forks=[
    fork('B',{op:'attr',id:'hair',name:'d',value:'M12 16Q31 24 39 55'}),
    fork('C',resource('blue')),
    fork('D',{op:'project.set',view:[-1,2,144,96]}),
    fork('E',{...resource('red'),mime:'image/png'})
  ];
  assert.deepEqual(invoke(['resources',forks[1],uri]).references,['swatch']);
  assert.notEqual(invoke(['resources',original,uri]).sha256,invoke(['resources',forks[1],uri]).sha256);
  const sameBytes=read(forks[3]);
  assert.equal(sameBytes.resources[uri].sha256,project.resources[uri].sha256);
  assert.notEqual(sameBytes.resources[uri].mime,project.resources[uri].mime);
  sameBytes.resources[uri].mime='IMAGE/SVG+XML';
  assert.equal(sourceFingerprint(sameBytes),sourceFingerprint(project));
  for(const forkFile of forks) {
    const unchanged=fs.readFileSync(forkFile);
    assert.equal(read(forkFile).revision,command.expectRevision);
    assert.notEqual(fingerprint(forkFile),command.expectSourceFingerprint);
    apply(forkFile,command,/源指纹/);
    apply(forkFile,candidate,/画幅或资源内容不同/);
    assert.deepEqual(fs.readFileSync(forkFile),unchanged);
  }
  const same=path.join(root,'另存重新打开.json');
  fs.copyFileSync(original,same);
  apply(same,candidate);
  assert.equal(read(same).structure.sourceFingerprint,command.expectSourceFingerprint);
  apply(same,command,/工程版本冲突/);
  const altered=read(original);
  altered.resources[uri].data=palette('green');
  const bad=path.join(root,'摘要不匹配.json');fs.writeFileSync(bad,JSON.stringify(altered));
  invoke(['info',bad],undefined,/SHA-256 与实际字节不符/);
});

test('older inferred projects preserve their review provenance across re-analysis until the local region is checked',t=>{
  const {root,file}=createProject(t),current=read(file),fresh=svgStructure(current);
  const oldHash=createHash('sha256').update(JSON.stringify([current.source.svg,current.view,[[uri,current.resources[uri].sha256]]])).digest('hex');
  assert.notEqual(oldHash,fresh.sourceFingerprint);
  for(const fingerprint of [oldHash,null]) {
    const previous=structuredClone(fresh),hair=previous.parts.find(p=>p.id==='hair');
    hair.status='confirmed';hair.confirmation={source:'local-review',note:'已核对发根'};
    if(fingerprint)previous.sourceFingerprint=fingerprint;else delete previous.sourceFingerprint;
    apply(file,{op:'structure.import',value:previous},fingerprint?/资源内容不同/:/缺少源指纹/);
    const reopened=path.join(root,(fingerprint?'旧指纹':'无指纹')+'.json');
    fs.writeFileSync(reopened,JSON.stringify({...current,structure:previous}));
    const bind={op:'structure.bind',id:'hair',parameter:'lean'};
    apply(reopened,bind,/重新分析或局部确认/);
    apply(reopened,{op:'structure.analyze'});
    const refreshed=read(reopened).structure,kept=refreshed.parts.find(p=>p.id==='hair').confirmation;
    assert.equal(refreshed.sourceFingerprint,fresh.sourceFingerprint);
    assert.equal(kept.note,'已核对发根');assert.equal(kept.sourceFingerprint,fingerprint);
    apply(reopened,bind,/重新分析或局部确认/);
    apply(reopened,{op:'batch',commands:[{op:'structure.confirm',id:'hair',note:'在当前材质上复核'},bind]});
    const checked=read(reopened);
    assert.equal(checked.structure.parts.find(p=>p.id==='hair').confirmation.sourceFingerprint,fresh.sourceFingerprint);
    assert.ok(checked.rig.bones.some(b=>b.id==='auto/hair'));
    invoke(['undo',reopened]);
    assert.deepEqual(read(reopened).structure,refreshed);
    apply(reopened,bind,/重新分析或局部确认/);
  }
});

test('checked imports match preview across saves with nonzero neutral, additive motion, undo and redo',t=>{
  const {root,file}=createProject(t),before=read(file),initialBytes=fs.readFileSync(file);
  const {data,command,report}=externalDraft(before);
  assert.equal(report.linked,2);
  assert.deepEqual(invoke(['sample',file,'.5']),{lean:9});
  const base=makeSkeleton(before.rig);
  assert.ok(Math.abs(base({lean:7}).delta.get('arm')[1])<1e-12);
  assert.ok(Math.abs(base({lean:9}).delta.get('arm')[1]-Math.sin(4*Math.PI/180))<1e-12);
  const draft=path.join(root,'预览.json'),preview=invoke(['preview',file,'-',draft],command);
  assert.equal(preview.baseRevision,before.revision);
  assert.deepEqual(fs.readFileSync(file),initialBytes);
  const reopened=path.join(root,'已保存.json');fs.copyFileSync(file,reopened);
  apply(reopened,command);
  const committed=read(reopened);
  assert.deepEqual(committed,read(draft));
  assert.deepEqual(exportFormat(committed,'cubism-cdi3').data,data);
  assert.deepEqual(committed.rig.parameters.lean,{...before.rig.parameters.lean,label:'摆动'});
  assert.equal(committed.rig.parameters.lift.default,6);
  assert.deepEqual(committed.pose,{lean:8,lift:6});
  assert.deepEqual(invoke(['sample',reopened,'.5']),{lean:9,lift:6});
  assert.equal(fingerprint(reopened),command.expectSourceFingerprint);
  invoke(['undo',reopened]);
  const undone=read(reopened);
  assert.deepEqual(undone.rig,before.rig);assert.deepEqual(undone.pose,before.pose);
  assert.equal(undone.interop,undefined);
  invoke(['redo',reopened]);
  const redone=read(reopened);
  assert.deepEqual(redone.rig,committed.rig);assert.deepEqual(redone.interop,committed.interop);
  assert.deepEqual(invoke(['sample',reopened,'.5']),{lean:9,lift:6});
  apply(reopened,command,/工程版本冲突/);
  invoke(['undo',reopened]);
  apply(reopened,{op:'project.set',title:'另一个方案'});
  invoke(['redo',reopened],undefined,/没有可重做/);
});
