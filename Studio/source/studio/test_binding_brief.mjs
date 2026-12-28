import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {blankProject} from './project-settings.mjs';
import {bindingBrief,bindingFile,bindingPlan,bindingHelp} from './binding-brief.mjs';
import {documentSession} from './model.mjs';
import {sourceFingerprint} from './source-identity.mjs';
import {digestText} from './resource-digest.mjs';
import {nativeStrokeSampling} from './source-stroke-record.mjs';

function scene(){
  const m=blankProject('笔触',100,100);
  m.source.svg.push(['path',{id:'hair-a',d:'M10 10 L10 90',fill:'none',stroke:'#abcd00'}],
    ['path',{id:'hair-b',d:'M70 10 L70 90',style:'stroke: #ABCD00; fill: none'}],
    ['rect',{id:'hand',x:'0',y:'35',width:'100',height:'30',fill:'red'}]);
  return m;
}

const note='发根位于上端，左右同向摆动';
const bind={do:'bind',refs:['p1','p2'],parameter:'sway'};

test('stable project refs, regional filters, declared paints and a short help page',()=>{
  const m=scene(),before=structuredClone(m),a=bindingBrief(m,{kind:'hair',limit:1});
  const b=bindingBrief(m,{key:a.key,kind:'hair',cursor:a.next,limit:1,detail:true});
  assert.equal(a.total,2);
  assert.equal(b.rows[0][0],'p2');
  assert.equal(b.rows[0].at(-1).choices[0][0],'current');
  assert.deepEqual(bindingBrief(m,{q:'hair',region:[68,8,5,5]}).rows.map(r=>r[0]),['p2']);
  assert.equal(bindingBrief(m,{table:'ink',paint:'#abcd00'}).total,2);
  assert.equal(bindingBrief(m,{kind:'hair',region:[68,8,5,5],inside:true}).total,0);
  assert.equal(bindingBrief(m,{kind:'hair',region:[68,8,5,84],inside:true,source:'current'}).total,1);
  assert.equal(bindingBrief(m,{refs:['p2'],bound:false}).total,1);
  assert.ok(Buffer.byteLength(JSON.stringify(bindingHelp))<=1024);
  assert.deepEqual(m,before);
  for(const query of [{region:[1,2,0,4]},{cursor:-1},{limit:31},{table:'constructor'},{typo:'x'},{bound:'false'}])
    assert.throws(()=>bindingBrief(m,query));
});

test('one reviewed batch, one undo, reversible redo and stale project protection',()=>{
  const m=scene(),s=documentSession(m),before=structuredClone(m),{key}=bindingBrief(m);
  const {command,summary}=bindingPlan(m,{key,note,actions:[bind]});
  assert.deepEqual(summary.ops,{'structure.analyze':1,'structure.confirm':2,'structure.bind':2});
  assert.deepEqual(m,before);
  s.dispatch(command);
  const applied=structuredClone(m.rig);
  assert.equal(m.history.cursor,1);
  assert.equal(m.structure.parts[0].confirmation.source,'agent-review');
  assert.equal(m.structure.parts[1].confirmation.note,note);
  assert.equal(bindingBrief(m,{kind:'hair',bound:true}).total,2);
  assert.throws(()=>bindingPlan(m,{key,note,actions:[bind]}),/key/);
  assert.throws(()=>bindingPlan(m,{key:bindingBrief(m).key,note,actions:[bind]}),/已有绑定/);
  s.dispatch({op:'undo'});
  assert.deepEqual(m.rig,before.rig);
  assert.deepEqual(m.structure,before.structure);
  assert.throws(()=>s.dispatch(command),/版本冲突/);
  s.dispatch({op:'redo'});
  assert.deepEqual(m.rig,applied);
});

test('a malformed or conflicting operation rejects the entire preview',()=>{
  const m=scene(),{key}=bindingBrief(m),before=structuredClone(m);
  for(const actions of [[bind,bind],[{...bind,refs:['p1','p999']}],[{...bind,control:'x'}],
    [{...bind,refs:['p1'],owner:'p1'}],[{...bind,refs:['i1']}],[{...bind,candidate:'missing'}]])
    assert.throws(()=>bindingPlan(m,{key,note,actions}));
  assert.throws(()=>bindingPlan(m,{key,actions:[bind]}),/note/);
  assert.deepEqual(m,before);
  m.source.svg.at(-1)[1].fill='blue';
  assert.throws(()=>bindingPlan(m,{key,note,actions:[bind]}),/key/);
});

test('group-owned ink is bound, can be found by material or link, and never exposes path data',()=>{
  const m=JSON.parse(fs.readFileSync(new URL('./examples/hair-hand-evidence/separate-layers.svgrig.json',import.meta.url)));
  const q={table:'ink',owner:'strand-paint-lines',bound:true,detail:true,limit:30};
  const page=bindingBrief(m,q);
  assert.equal(page.total,15);
  assert.equal(bindingBrief(m,{...q,owner:'paint-link'}).total,15);
  assert.equal(bindingBrief(m,{q:'native-path-13',bound:true}).total,1);
  assert.equal(JSON.stringify(page).includes('"d":'),false);
});

function strokeReport(model){
  const selection='specified-source-paths',foreground='hand',view=model.view,pixelSize=[100,100],target='hair-a';
  const key=[selection,null,foreground,[target],view,...pixelSize];
  const span={range:[25,55],points:[[10,35],[10,50],[10,65]],opaqueSamples:30};
  return {schema:1,id:'stroke/'+digestText(JSON.stringify(key)),basis:'native-stroked-subpath-alpha',
    selection,foreground,sourceRevision:model.revision,sourceFingerprint:sourceFingerprint(model),view,pixelSize,
    step:1,...nativeStrokeSampling,strokes:[{target,pathHash:digestText('M10 10 L10 90'),localToRoot:[1,0,0,1,0,0],
      subpaths:[{index:0,length:80,spans:[span]}]}]};
}

test('a spec file resolves its own relative observation and never overwrites inputs or failed plans',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'binding-brief-'));
  t.after(()=>fs.rmSync(dir,{force:true,recursive:true}));
  const file=path.join(dir,'scene.json'),arg=path.join(dir,'spec.json'),dst=path.join(dir,'commands.json');
  const m=scene(),report=strokeReport(m);
  fs.writeFileSync(file,JSON.stringify(m));
  fs.writeFileSync(path.join(dir,'observation.json'),JSON.stringify(report));
  const q={report:'observation.json'};
  fs.writeFileSync(arg,JSON.stringify(q));
  const {key}=await bindingFile('binding-brief',file,arg);
  fs.writeFileSync(arg,JSON.stringify({...q,key,note,actions:[{...bind,refs:['s1'],root:'wrong'}]}));
  await assert.rejects(bindingFile('binding-plan',file,arg,dst),/root/);
  assert.equal(fs.existsSync(dst),false);
  fs.writeFileSync(arg,JSON.stringify({...q,key,record:true}));
  const result=await bindingFile('binding-plan',file,arg,dst);
  assert.equal(result.commandBytes,fs.statSync(dst).size);
  await assert.rejects(bindingFile('binding-plan',file,arg,dst),/EEXIST/);
  assert.deepEqual(JSON.parse(fs.readFileSync(file)),m);
  assert.equal(JSON.parse(fs.readFileSync(dst)).commands[0].op,'structure.strokeImport');
});

test('an authored continuous stroke retains its review and cannot be confused with another measurement',()=>{
  const m=scene(),report=strokeReport(m),{key,table,rows}=bindingBrief(m,{report});
  assert.equal(table,'strokes');
  assert.deepEqual(rows[0].slice(0,6),['s1','hair-a','hand','covered',0,1]);
  const actions=[{refs:['s1'],do:'bind',parameter:'sway',root:'start'}];
  const {command}=bindingPlan(m,{report,key,note,actions});
  const other=structuredClone(report);
  other.strokes[0].subpaths[0].spans[0].opaqueSamples++;
  assert.throws(()=>bindingPlan(m,{report:other,key,note,actions}),/key/);
  documentSession(m).dispatch(command);
  assert.equal(m.rig.curves[0].evidence.review.note,note);
  assert.equal(bindingBrief(m,{table:'strokes',bound:true}).total,1);
  assert.throws(()=>bindingBrief(m,{report}),/工程已变化/);
});
