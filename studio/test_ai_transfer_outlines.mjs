import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {prepareEdit} from './ai-task.mjs';
import {findItems} from './ai-query.mjs';
import {templateMeasure} from './ai-transfer-source.mjs';
import {captureLibrary} from './binding-template.mjs';
import {readSource} from './face-plan.mjs';
import {documentSession,sample} from './model.mjs';
import {blankProject} from './project-settings.mjs';
import {regularCage} from './keyforms.mjs';

const face=readSource(fileURLToPath(new URL('examples/face-plan.svg',import.meta.url)));
const fresh=()=>documentSession(structuredClone(face));
const line=[[0,0,'linear'],[1,1,'linear']];
const source=prepareEdit(fresh(),{
  timeline:{duration:1,loop:false},paint:[
    {id:'upperL',points:{region:[160,242,68,8],kind:'handle',counts:[3],by:[3.48,6.96],key:{parameter:'lid',at:1,create:true}}},
    {id:'upperL',points:{region:[222,244,5,4],kind:'handle',counts:[1],by:[-1.74,5.22],key:{parameter:'lid',at:.5}}},
    {id:'browL',points:{region:[185,225,5,5],kind:'handle',counts:[1],by:[0,-3.48],key:{parameter:'brow',at:1,create:true}}}
  ],keys:{params:{lid:line,brow:line}}
}).draft.model;
const mirror={from:source,parts:{upperL:'upperR'},parameters:{lid:'rightLid'},mirror:true,create:true};
const points=(model,id,pose)=>findItems(model,{ids:[id],points:{kind:'handle',space:'local',pose}})
  .items[0].points.map(p=>p.slice(3));

test('猫眼跨稿 · 只带眼线主轨、镜像三个柄和手修中键，复开后任意时刻与解析结果一致',()=>{
  const dest=fresh(),before=structuredClone(dest.model),old=structuredClone(source);
  const {command,result}=prepareEdit(dest,{transfer:{...mirror,motion:'main',play:true}});
  assert.deepEqual(dest.model,before);assert.deepEqual(source,old);
  const {skins,forms,outlines,omitted,newParameters}=result.transfer;
  assert.deepEqual([skins,forms,outlines,omitted,newParameters],[0,0,1,1,1]);
  dest.dispatch(command);
  const reopened=documentSession(JSON.parse(JSON.stringify(dest.model))),m=reopened.model;
  assert.deepEqual(m.source,before.source);
  assert.deepEqual(Object.keys(m.animation.clips[0].tracks),['rightLid']);
  assert.equal(m.history.cursor,1);
  for(let i=0;i<=64;i++){
    const t=i/64,pose=sample(m,t);
    assert.equal(pose.rightLid,t);
    const c2=t<=.5?[-37+4*t,-49+12*t]:[-29-12*t,-45+4*t];
    assert.deepEqual(points(m,'upperR',pose),[[35-4*t,-51+8*t],c2,[-15-4*t,-48+8*t]]);
  }
  reopened.dispatch({op:'undo'});
  assert.deepEqual(m.rig,before.rig);assert.deepEqual(m.animation,before.animation);
  reopened.dispatch({op:'redo'});
  assert.deepEqual(m.rig,dest.model.rig);assert.deepEqual(m.animation,dest.model.animation);
});

function fabric(dest){
  const m=blankProject('带网格的短线',180,120),target=dest?'b':'a';
  const d=dest?'M80 20 C68 24 65 32 56 36 C47 40 44 36 38 28 L32 28 L32 44 Z':'m0 0 c4 2 5 6 8 8 s4 0 6 -4 h2 v8 z';
  const transform=dest?'translate(120 10) scale(-1 1.2)':'translate(12 4) scale(2 2)';
  m.source.svg.push(['g',{id:'group',transform},['path',{id:target,d}]]);
  const mesh=dest?regularCage(32,20,48,24,3,2):regularCage(0,0,16,12,1,1);
  m.rig.skins=[{id:target+'Grid',target,mesh}];
  if(dest){
    m.rig.parameters={blink:{min:2,max:6,default:2}};m.pose={blink:2};
  }else{
    m.rig.parameters={tilt:{min:0,max:1}};m.pose={tilt:0};
    const base={id:'lift',target,axes:[{parameter:'tilt',keys:[0,1]}]};
    m.rig.forms=[{...base,keys:[{at:[1],value:{offsets:mesh.vertices.map(()=>[.25,.5])}}]}];
    m.rig.outlines=[{...base,refs:[[1,'c2'],[2,'c1']],topology:'MCCLLZ',
      keys:[{at:[1],locked:true,value:{offsets:[[1,2],[-2,1]]}}]}];
  }
  return documentSession(m);
}

test('同名网格形和轮廓形 · 网格从 4 点插到 12 点，隐式柄仍是两个原地址，按局部宽高分别缩放',()=>{
  const src=fabric(false),dest=fabric(true);
  const spec={from:src.model,parts:{a:'b'},parameters:{tilt:'blink'},mirror:true};
  const trial=opts=>prepareEdit(dest,{transfer:{...spec,...opts}});
  const {draft,result}=trial({}),{rig}=draft.model;
  assert.deepEqual([result.transfer.forms,result.transfer.outlines],[1,1]);
  assert.deepEqual(rig.forms[0].keys[0].value.offsets,Array(12).fill([-.75,1]));
  const [f]=rig.outlines;
  assert.deepEqual(f.axes,[{parameter:'blink',keys:[2,6]}]);
  assert.deepEqual(f.refs,[[1,'c2'],[2,'c1']]);
  assert.deepEqual(f.keys,[{at:[6],locked:true,value:{offsets:[[-3,4],[6,2]]}}]);
  assert.equal(f.pivot,undefined);
  assert.deepEqual(points(draft.model,'b',{blink:4}),[[68,24],[63.5,34],[50,41],[44,36]]);
  assert.equal(trial({forms:false,parameters:{},rebind:true}).draft.model.rig.outlines,undefined);
  assert.equal(trial({outlines:false}).result.transfer.forms,1);
  assert.equal(trial({forms:false,outlines:true}).result.transfer.outlines,1);
  const tpl=captureLibrary(src.model,{outlines:['lift']},templateMeasure(src));
  assert.deepEqual(tpl.meshes,{});assert.deepEqual(tpl.forms,[]);
  assert.ok(!tpl.source&&!tpl.history);
  const original=structuredClone(tpl);
  assert.deepEqual(trial({from:tpl}).draft.model.rig.outlines,[f]);assert.deepEqual(tpl,original);
  assert.throws(()=>trial({from:tpl,outlines:false}),/已经选定/);
});

test('非路径、段序改变、默认位不合、手修与 ID 冲突、整批移除均明确拒写',()=>{
  const s=fresh(),trial=opts=>prepareEdit(s,{transfer:{...mirror,...opts}});
  assert.throws(()=>trial({parts:{upperL:'irisR'}}),/SVG 路径 irisR/);
  assert.throws(()=>trial({parts:{upperL:'whiteR'}}),/whiteR 轮廓段序/);
  assert.throws(()=>trial({outlines:1}),/布尔值/);
  assert.throws(()=>trial({forms:false}),/没有可迁移/);
  s.dispatch({op:'param.set',id:'wide',value:{min:-1,max:1,default:0}});
  assert.throws(()=>trial({parameters:{lid:'wide'}}),/默认值/);
  const {command,draft}=trial({}),id=draft.model.rig.outlines[0].id;
  assert.throws(()=>prepareEdit(s,{transfer:mirror,ops:[{op:'outline.remove',id}]}),/移除了迁移的轮廓键/);
  s.dispatch(command);
  const snapshot=structuredClone(s.model);
  assert.throws(()=>trial({}),/轮廓键 ID 冲突/);
  assert.throws(()=>trial({prefix:'other-',rebind:true}),/同轴轮廓键/);
  assert.deepEqual(s.model,snapshot);
});

test('部分匹配 · 无效眼线不留孤立参数，显式请求、独立参数和仍被动作引用的轴保留',()=>{
  const trial=opts=>prepareEdit(fresh(),{transfer:{from:source,parts:{upperL:'browR'},allowPartial:true,create:true,...opts}});
  assert.throws(()=>trial({}),/没有可迁移.*轮廓段序/);
  const parts={upperL:'browR',browL:'browL'};
  const one=trial({parts});
  assert.equal(one.result.transfer.skipped,1);
  assert.deepEqual(Object.keys(one.draft.model.rig.parameters),['brow']);
  assert.ok(trial({parts,parameters:{lid:'spare'}}).draft.model.rig.parameters.spare);
  assert.ok(trial({motion:'main'}).draft.model.rig.parameters.lid);
  const s=documentSession(source);
  const tpl=captureLibrary(source,{outlines:source.rig.outlines.map(f=>f.id)},templateMeasure(s));
  tpl.parameters.extra={min:0,max:1};
  assert.deepEqual(Object.keys(trial({parts,from:tpl}).draft.model.rig.parameters),['brow','extra']);
});

test('多轴轮廓模板 · 影响窗口、循环标志和稀疏格点随两条参数轴一起变换',()=>{
  const s=fresh(),origin=documentSession(source);
  const tpl=captureLibrary(source,{outlines:['outline:upperL:lid']},templateMeasure(origin));
  const [f]=tpl.outlines;
  tpl.parameters.glance={min:-1,max:1,default:0};
  Object.assign(f.axes[0],{influence:[0,.5,1],repeat:true});
  f.axes.push({parameter:'glance',keys:[-1,0,1]});
  for(const key of f.keys)key.at.push(1);
  s.dispatch({op:'param.set',id:'wide',value:{min:10,max:30,default:10}});
  s.dispatch({op:'param.set',id:'direction',value:{min:-2,max:2,default:0}});
  const transfer={...mirror,from:tpl,parameters:{lid:'wide',glance:'direction'},create:false};
  const {model}=prepareEdit(s,{transfer}).draft;
  assert.deepEqual(model.rig.outlines[0].axes,[
    {parameter:'wide',keys:[10,20,30],influence:[10,20,30],repeat:true},
    {parameter:'direction',keys:[-2,0,2]}
  ]);
  assert.deepEqual(points(model,'upperR',{wide:20,direction:1}),[[34,-49],[-36,-46],[-16,-46]]);
  assert.deepEqual(points(model,'upperR',{wide:15,direction:2}),[[34.5,-50],[-36.5,-47.5],[-15.5,-47]]);
  assert.deepEqual(points(model,'upperR',{wide:10,direction:2}),points(face,'upperR',{}));
  f.refs[0]=[4,'end'];
  assert.throws(()=>prepareEdit(s,{transfer}),/轮廓点/);
});
