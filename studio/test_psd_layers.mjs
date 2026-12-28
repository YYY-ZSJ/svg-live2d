import test from 'node:test';
import assert from 'node:assert/strict';
import {documentSession} from './model.mjs';
import {blankProject} from './project-settings.mjs';
import {psdPlan} from './psd-plan.mjs';
import {psdImages,readPsdLayers} from './psd-images.mjs';
import {indexLayers,queryLayers} from './layer-tree.mjs';
import {vectorArtIssues} from '../svg-live2d/template/vector-art.mjs';

const project=()=>documentSession(blankProject('剪贴与改稿',12,12));
const pixels=(...colors)=>({width:colors.length,height:1,data:new Uint8ClampedArray(colors.flatMap(c=>[c,c,c,255]))});
const layer=(id,options={})=>({id,name:'饰物'+id,top:2,left:3,imageData:pixels(255,0),...options});
const decode=(...children)=>psdImages({width:12,height:12,children},(w,h,rgba)=>Buffer.from(rgba).toString('base64'));
const load=(s,doc,options)=>s.dispatch(psdPlan(s.model,doc,options).command);

test('A01 · PSD 剪贴链只作用在同组底图，透明度各施加一次；像素蒙版位置与密度',()=>{
  const mask={top:2,left:4,defaultColor:0,imageData:pixels(85),userMaskDensity:.75};
  const doc=decode(layer(2),layer(3,{opacity:.5,mask}),layer(4,{clipping:true,opacity:.8}),layer(5,{clipping:true,blendMode:'soft light'}));
  const [back,group]=doc.layers;
  assert.equal(back.id,'psd-2');assert.equal(group.alpha,.5);
  assert.deepEqual(group.children.map(c=>[c.alpha,c.alphaMode??'over']),[[1,'over'],[.8,'atop'],[1,'atop']]);
  assert.equal(group.children[2].mode,'soft-light');
  assert.deepEqual([...Buffer.from(group.children[0].image.data,'base64')],[255,255,255,64,0,0,0,128]);
  const s=project();load(s,doc);
  assert.equal(s.model.rig.composites.length,3);
  assert.equal(vectorArtIssues(s.model.source).length,4);
  assert.equal(queryLayers(indexLayers(s.model.source.svg),{term:'饰物4'}).total,1);
  const {command}=psdPlan(s.model,doc);assert.equal(command.commands.length,0);
  s.dispatch({op:'undo'});assert.equal(s.index.size,1);assert.ok(!s.model.resources);
});

test('A01 · PSD 改名、补明暗、新增、缺失、换编号、调层序按单次事务处理',()=>{
  const s=project();load(s,decode(layer(11),layer(12),layer(13)));
  s.dispatch({op:'attr',id:'psd-11',name:'transform',value:'translate(1 2)'});
  const prior=structuredClone(s.model.source),original=structuredClone(s.model.resources);
  const incoming=decode(layer(22,{hidden:true}),layer(11,{name:'金线',imageData:pixels(77,77),left:4,blendMode:'multiply'}),layer(14));
  const a=psdPlan(s.model,incoming,{remap:{'psd-22':'psd-12'}});
  assert.deepEqual(a.report.missing,['psd-13']);assert.equal(a.report.added.length,1);
  s.dispatch(a.command);
  assert.equal(s.index.get('psd-11')[1].x,'3');
  assert.equal(s.index.get('psd-11')[1].transform,'translate(1 2)');
  assert.equal(s.index.get('psd-12')[1].display,undefined);
  assert.notEqual(s.model.resources['psd/psd-11.png'].data,original['psd/psd-11.png'].data);
  assert.deepEqual(psdPlan(s.model,incoming).report.added,[]);
  s.dispatch({op:'undo'});assert.deepEqual(s.model.source,prior);assert.deepEqual(s.model.resources,original);
  const opts={geometry:true,order:true,style:true,remap:{'psd-22':'psd-12','psd-14':'psd-13'}};
  load(s,incoming,opts);
  assert.equal(s.index.get('psd-11')[1].x,'4');assert.equal(s.index.get('psd-12')[1].display,'none');
  assert.equal(s.model.rig.composites[0].mode,'multiply');
  assert.deepEqual(s.index.get('psd').slice(2).map(n=>n[1].id),['psd-12','psd-11','psd-13']);
  assert.deepEqual(psdPlan(s.model,incoming,{style:true,geometry:true,order:true}).command.commands,[]);
  s.dispatch({op:'undo'});assert.deepEqual(s.model.source,prior);
  assert.throws(()=>load(s,incoming,{remap:{'psd-22':'psd-11'}}),/冲突/);
  assert.throws(()=>load(s,{...incoming,width:16}),/画幅/);
  assert.throws(()=>load(s,decode({id:99,name:'其他',children:[layer(11)]})),/父组/);
  assert.deepEqual(s.model.source,prior);
});

test('A01 · 只映射底图和组编号时自动保留剪贴组、擦除蒙版及跳过组的子层',()=>{
  const s=project();
  const doc=(id,group)=>decode(layer(id),layer(4,{clipping:true}),{id:group,name:'饰边',
    mask:{top:2,left:2,imageData:pixels(0)},children:[layer(6)]});
  load(s,doc(3,5));
  const incoming=doc(13,15),remap={'psd-13':'psd-3','psd-15':'psd-5'};
  load(s,incoming,{remap});
  assert.equal(s.index.get('clip-psd-3')[1]['data-psd-key'],'clip-psd-13');
  assert.equal(s.index.get('cut-psd-5')[1]['data-psd-key'],'cut-psd-15');
  assert.deepEqual(psdPlan(s.model,incoming).command.commands,[]);
  const {report}=psdPlan(s.model,incoming,{keep:['psd-5','clip-psd-3']});
  assert.deepEqual(report.missing,[]);assert.equal(report.kept.length,2);
});

test('A01 · 缺失层仍占用来源编号，拒绝意外复用，允许两层显式互换编号',()=>{
  const s=project();load(s,decode(layer(1),layer(2)));
  assert.throws(()=>load(s,decode(layer(1)),{remap:{'psd-1':'psd-2'}}),/来源编号冲突/);
  load(s,decode(layer(1),layer(2)),{remap:{'psd-1':'psd-2','psd-2':'psd-1'}});
  assert.equal(s.index.get('psd-1')[1]['data-psd-key'],'psd-2');
  assert.deepEqual(psdPlan(s.model,decode(layer(1),layer(2))).command.commands,[]);
  load(s,decode(layer(3)),{remap:{'psd-3':'psd-1'}});
  assert.throws(()=>load(s,decode(layer(2))),/旧编号重新出现/);
});

test('A01 · PSD 文件头、层编号或剪贴范围不完整时留下位置说明',async()=>{
  assert.throws(()=>decode(layer(5),layer(5)),/重复/);
  assert.throws(()=>decode(layer(4,{clipping:true})),/剪贴层/);
  assert.throws(()=>decode(),/保留图层/);
  const fallback=decode(layer(null,{name:'心 (一)'}),{name:'调整',adjustment:{}});
  assert.equal(fallback.warnings.length,3);
  const file=new Blob(['abc']);
  await assert.rejects(readPsdLayers(file,{}),/PSD/);
  const header=new DataView(new ArrayBuffer(26));header.setUint32(0,0x38425053);header.setUint16(4,1);
  await assert.rejects(readPsdLayers(new Blob([header]),{}),/RGB/);
});

test('A01 · PSD 纯色三次闭合形状不需要贴图，可调控制柄、改色和恢复原形',()=>{
  const points=[[0,1,0,1,0,2],[2,3,2,4,2,4],[4,3,4,1,3,1]];
  const shape=(red=190,x=0)=>layer(7,{
    name:'花瓣',vectorFill:{type:'color',color:{r:red,g:0,b:16}},
    vectorMask:{paths:[{open:false,operation:'combine',fillRule:'even-odd',
      knots:points.map(p=>({points:p.map((v,i)=>i%2?v:v+x)}))}]}
  });
  const s=project(),first=decode(shape());
  load(s,first);
  const data=()=>s.index.get('psd-7')[1];
  const d='M0 1C0 2 2 3 2 4C2 4 4 3 4 1C3 1 0 1 0 1Z';
  assert.equal(data().d,d);assert.equal(data().fill,'#be0010');
  assert.equal(s.model.resources,undefined);assert.deepEqual(vectorArtIssues(s.model.source),[]);
  const next=decode(shape(120,2));
  load(s,next);
  assert.equal(data().d,d);assert.equal(data().fill,'#780010');
  load(s,next,{geometry:true});
  assert.notEqual(data().d,d);
  s.dispatch({op:'undo'});assert.equal(data().d,d);
  for(const extra of [{effects:{}},{vectorStroke:{strokeEnabled:true}},{mask:{defaultColor:0}}]){
    assert.ok(decode({...shape(),...extra}).layers[0].image);
  }
});
