import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {documentSession} from './model.mjs';
import {blankProject} from './project-settings.mjs';
import {facePlanCommand,facePlanHelp,faceRecipe} from './face-plan.mjs';
import {measureFace} from './face-layout.mjs';
import {prepareEdit} from './ai-task.mjs';
import {sampleItems} from './ai-query.mjs';

const sample=file=>fileURLToPath(new URL('examples/'+file,import.meta.url));
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
function workspace(t){
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'studio-avatar-'));
  t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
  return name=>path.join(folder,name);
}

test('头像 · 一份分层 SVG 一步生成 7 通道，试算另存一致，可重开、撤销并录入公开表演',t=>{
  const file=workspace(t),source=sample('face-plan.svg'),plan=sample('face-plan.json'),dest=file('cat.json');
  const input=fs.readFileSync(source);
  assert.deepEqual(read(plan),facePlanHelp.examples[0]);
  const found=facePlanCommand(source);
  assert.deepEqual(found.eyesFound.L.iris,['irisL','pupilL']);
  assert.deepEqual(found.eyesFound.L.light,['lightL']);
  assert.equal(found.eyes,0);
  const trial=facePlanCommand(source,plan);
  assert.equal(trial.preview,true);assert.equal(trial.eyes,2);
  assert.equal(trial.forms,17);assert.equal(trial.turn.parts,15);
  assert.equal(Object.keys(trial.channels).length,7);
  assert.deepEqual(facePlanCommand(source,plan,dest),{...trial,preview:false,output:dest});
  assert.deepEqual(fs.readFileSync(source),input);
  const m=read(dest),s=documentSession(m);
  s.dispatch({op:'undo'});assert.equal(m.rig.forms,undefined);
  assert.equal(m.rig.eyes.length,0);assert.deepEqual(m.rig.parameters,{});
  s.dispatch({op:'redo'});assert.deepEqual(m.rig,read(dest).rig);
  const {draft}=prepareEdit(s,read(sample('face-performance.json')));
  const q=sampleItems(draft.model,{times:[1.2,2.55,3.3],params:['blink','open','roll']});
  assert.equal(q.rows[0][1],1);assert.equal(q.rows[1][2],1);assert.equal(q.rows[2][3],24);
});

test('头像 · 原生双眼增设视线，已有眼睑、声轨和画稿保留，不覆盖目标',t=>{
  const file=workspace(t),source=sample('crystal.svgrig.json'),dest=file('crystal.json');
  const original=read(source),plan=JSON.stringify(facePlanHelp.examples[1]);
  const result=facePlanCommand(source,plan,dest);
  assert.deepEqual(result.gaze,[[4,2],[4,2]]);
  assert.equal(result.commands,4);
  const m=read(dest),s=documentSession(m);
  assert.deepEqual(m.rig.eyes,original.rig.eyes);
  assert.deepEqual(m.source,original.source);assert.deepEqual(m.animation,original.animation);
  s.dispatch({op:'undo'});assert.deepEqual(m.rig,original.rig);
  s.dispatch({op:'redo'});assert.deepEqual(m.rig,read(dest).rig);
  assert.throws(()=>facePlanCommand(source,plan,dest),{code:'EEXIST'});
  assert.throws(()=>facePlanCommand(source,'{"gaze":[-1,2]}',file('bad.json')),{at:'gaze'});
  assert.equal(fs.existsSync(file('bad.json')),false);
  assert.deepEqual(read(source),original);
});

test('头像 · 手绘键保护、变换叠层、局部角色配方与版本冲突',()=>{
  const model=blankProject('几何',300,240),s0=model.source.svg;
  s0.push(['g',{id:'head',transform:'translate(125 70) rotate(19) scale(-1 1.5)'},
    ['ellipse',{id:'outline',cx:'0',cy:'0',rx:'96',ry:'63'}],
    ['rect',{id:'gem',x:'-8',y:'-3',width:'16',height:'9'}]]);
  const session=documentSession(model),geometry=measureFace(model,['head','gem']);
  assert.deepEqual(geometry.get('gem').ancestors,['head']);
  assert.deepEqual(geometry.get('gem').size,[16,9]);
  assert.deepEqual(geometry.get('head').size,[192,126]);
  const spec={turn:{parts:{face:'outline',nose:'gem'}}};
  session.dispatch(faceRecipe(session,spec).command);
  const nose=model.rig.forms.find(f=>f.target==='gem');
  nose.keys[0].locked=true;
  const locked=structuredClone(nose.keys[0]);
  assert.throws(()=>faceRecipe(session,{revision:0,...spec}),{at:'revision'});
  const next=faceRecipe(session,{turn:{depth:{gem:.76},horizontal:15}});
  session.dispatch(next.command);
  assert.equal(next.summary.turn.kept,1);
  const edited=model.rig.forms.find(f=>f.target==='gem');
  assert.equal(edited.face.depth,.76);
  assert.deepEqual(edited.keys.find(k=>k.locked),locked);
});

test('头像 · 避免误绑、嵌套眼和过早修改',()=>{
  const m=blankProject('拒绝误绑',128,128);
  m.source.svg.push(['path',{id:'白',d:'M0 0Q10 -12 20 0Q10 12 0 0Z'}],
    ['g',{id:'瞳'},['circle',{id:'瞳内',cx:'10',cy:'0',r:'5'}]]);
  const s=documentSession(m);
  const run=spec=>faceRecipe(s,spec);
  assert.throws(()=>run({turn:true}),{at:'turn'});
  assert.throws(()=>run({eyes:{L:{white:'白',iris:['瞳','瞳内']}}}),{at:'eyes.L',message:/嵌套/});
  assert.throws(()=>run({eyes:{L:{white:'白',iris:'瞳'},R:{white:'白',iris:'瞳'}}}),{at:'eyes.R'});
  assert.throws(()=>run({mouth:{target:'白',height:0}}),{at:'mouth'});
  assert.equal(m.history.cursor,0);assert.deepEqual(m.rig.parameters,{});
  s.dispatch(run({eyes:{L:{white:'白',iris:'瞳'}},gaze:true}).command);
  assert.equal(m.rig.eyes.length,1);assert.equal(m.rig.gazes.length,1);
});

test('圆与椭圆眼白保留原画，局部量测、拟合、重新绑定与重做共用同一轮廓',()=>{
  const m=blankProject('圆眸',320,160);
  for(const [end,shape,attrs] of [['L','ellipse',{rx:'45px',ry:'24'}],['R','circle',{r:'29'}]]){
    m.source.svg.push(['g',{id:'eye'+end,transform:'translate(85 90) rotate(-12)'},
      [shape,{id:'white'+end,...attrs}],['circle',{id:'iris'+end,r:'18'}],
      ['path',{id:'upper'+end,d:'M-45 0Q0 -46 45 0',fill:'none'}]]);
  }
  const s=documentSession(m),before=structuredClone(m.source);
  s.dispatch(faceRecipe(s,{eyes:true,gaze:true}).command);
  assert.deepEqual(m.source,before);
  assert.deepEqual(m.rig.gazes.map(g=>g.travel),[[13.5,7.2],[8.7,8.7]]);
  for(const eye of m.rig.eyes){
    const points=eye.restUpper;
    assert.equal(points.length,25);
    assert.ok(points[12][1]<-23&&points.every(([x],i)=>!i||x>points[i-1][0]));
  }
  s.dispatch({op:'binding.rebind',id:'L',kind:'eye'});
  const rig=structuredClone(m.rig);
  s.dispatch({op:'undo'});s.dispatch({op:'undo'});
  assert.equal(m.rig.eyes.length,0);
  s.dispatch({op:'redo'});s.dispatch({op:'redo'});
  assert.deepEqual(m.rig,rig);assert.deepEqual(m.source,before);
  const reopened=documentSession(JSON.parse(JSON.stringify(m)));
  assert.throws(()=>reopened.dispatch({op:'attr',id:'whiteL',name:'rx',value:'0'}),/半径/);
  assert.deepEqual(reopened.model.source,before);
});

function simpleOvals(extra={},style=''){
  const m=blankProject('无上睫毛',320,160);
  if(style)m.source.svg.push(['style',{},style]);
  m.source.svg.push(['g',{id:'eyeL'},['ellipse',{id:'whiteL',rx:'45',ry:'24',...extra}],
    ['circle',{id:'irisL',r:'16'}]]);
  return documentSession(m);
}

test('没有独立睫毛的眼睛直接沿眼白附着，改稿后单条重拟合保留闭合比例和视线',()=>{
  const s=simpleOvals();
  s.dispatch(faceRecipe(s,{eyes:{L:{white:'whiteL',iris:'irisL',closedFraction:.59}},gaze:[5,3]}).command);
  const before=structuredClone(s.model.rig);
  s.dispatch({op:'attr',id:'whiteL',name:'ry',value:'34'});
  assert.deepEqual(s.model.rig.eyes[0].anchors.ids,['whiteL']);
  assert.throws(()=>s.dispatch({op:'binding.fitEye',id:'L',value:{}}),/无需传入/);
  assert.throws(()=>s.dispatch({op:'binding.fitEye',id:'R'}),/请先建立/);
  s.dispatch({op:'binding.fitEye',id:'L'});
  const after=structuredClone(s.model.rig),[eye]=after.eyes;
  assert.equal(eye.fit.closedFraction,.59);
  assert.equal(eye.anchors,undefined);
  assert.ok(eye.restUpper[12][1]<-33.9);
  assert.deepEqual(after.gazes,before.gazes);
  const reopened=documentSession(JSON.parse(JSON.stringify(s.model)));
  for(let i=0;i<2;i++)reopened.dispatch({op:'undo'});
  assert.deepEqual(reopened.model.rig,before);
  for(let i=0;i<2;i++)reopened.dispatch({op:'redo'});
  assert.deepEqual(reopened.model.rig,after);
});

test('CSS 控制眼白尺寸时停止拟合，普通颜色和其他图层的几何不受影响',()=>{
  for(const s of [simpleOvals({style:'rx:100px'}),simpleOvals({},'#whiteL { ry:30px }'),
    simpleOvals({},'g {transform: rotate(0.5turn)}')]){
    const before=structuredClone(s.model);
    assert.throws(()=>s.dispatch(faceRecipe(s,{eyes:true}).command),/CSS/);
    assert.deepEqual(s.model,before);
  }
  const s=simpleOvals({style:'fill:white'},'circle { r:15px }');
  s.dispatch(faceRecipe(s,{eyes:true}).command);
  assert.equal(s.model.rig.eyes[0].aperture,'whiteL');
});

test('外圈单独按原轮廓闭合，双眼共用旧轴，不给外圈建立多余视线',()=>{
  const s=simpleOvals(),m=s.model;
  s.dispatch({op:'create',tag:'ellipse',parent:'eyeL',id:'rimL',attrs:{rx:'50',ry:'28'}});
  const eyes={eyeL:{white:'whiteL',iris:'irisL',rim:'rimL'}};
  const gaze={x:'look',y:'lift',travel:[6,3]};
  const cmd=spec=>s.dispatch(faceRecipe(s,spec).command);
  for(const rim of ['irisL','eyeL','',null,['rimL'],'missing'])
    assert.throws(()=>cmd({eyes:{eyeL:{...eyes.eyeL,rim}}}));
  for(const invalid of [{x:'look',travel:[4,2]},{...gaze,x:'blink'},{...gaze,y:'look'},{...gaze,travel:[0,0]}])
    assert.throws(()=>cmd({eyes,gaze:invalid}));
  assert.equal(m.rig.eyes.length,0);
  cmd({eyes,gaze});
  assert.deepEqual(m.rig.gazes,[{surface:'eyeL',...gaze}]);
  assert.deepEqual(m.rig.eyes.map(e=>e.aperture),['whiteL','rimL']);
  assert.deepEqual(Object.keys(m.rig.parameters).sort(),['blink','lift','look']);
  cmd({gaze:[4,1]});
  assert.deepEqual(m.rig.gazes,[{surface:'eyeL',...gaze,travel:[4,1]}]);
  cmd({gaze:{...gaze,x:'switchX'}});
  assert.equal(m.rig.gazes[0].x,'switchX');
  assert.equal(m.rig.gazes.length,1);
});
