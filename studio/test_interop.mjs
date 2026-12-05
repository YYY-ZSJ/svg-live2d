import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareImport,exportFormat} from './interop.mjs';
import {documentSession,sample} from './model.mjs';
import {makeSkeleton} from './skeleton.mjs';
import {motionEventsBetween} from './motion-events.mjs';

function fresh(){
  const svg=['svg',{id:'art',viewBox:'0 0 80 80'},
    ['rect',{id:'ink',x:'8',y:'8',width:'8',height:'8',fill:'#472'}],
    ['rect',{id:'paper',x:'8',y:'8',width:'8',height:'8',fill:'#cfa'}]];
  return documentSession({format:'svg-live2d.studio',version:1,title:'interop-test',source:{svg},view:[0,0,80,80],
    rig:{parameters:{},eyes:[],occlusion:[],strands:[],physics:[],surfaces:[]},pose:{},animation:{duration:3,tracks:{}},revision:0,history:{cursor:0,entries:[]}});
}
const cdi={Version:3,Parameters:[{Id:'ParamTest',GroupId:'Controls',Name:'测试量'},{Id:'NoRange',GroupId:'',Name:'未知范围'}],
  ParameterGroups:[{Id:'Controls',GroupId:'',Name:'动作'}],Parts:[{Id:'Spec',Name:'图形'}]};
const source={skeleton:{spine:'4.2.22'},bones:[{name:'base',x:5,y:10},{name:'tip',parent:'base',x:6,length:3}],
  slots:[{name:'looks',bone:'tip',attachment:'a'}],skins:[{name:'default',attachments:{looks:{a:{path:'ink',width:8,height:8},b:{path:'paper',width:8,height:8}}}}],
  animations:{turn:{bones:{base:{rotate:[{value:0},{time:1,value:30}]},tip:{translate:[{x:0,y:0},{time:1,x:4,y:8}]}},
    slots:{looks:{attachment:[{name:'a'},{time:.6,name:'b'},{time:1}]}}}}};
const options={origin:[20,30],attachments:{looks:{a:'ink',b:'paper'}}};
function imported(s,data=source,opts=options) {
  const result=prepareImport(s.model,'spine-4.2',data,opts);s.dispatch(result.command);return result;
}
test('Spine event-only clip, inherited defaults and per-key audio values survive import, editing and reopening',()=>{
  const s=fresh(),data={skeleton:{spine:'4.2.22'},bones:[{name:'root'}],
    events:{ring:{int:2,float:.25,string:'key',audio:'ring.ogg',volume:.2,balance:-.5},quiet:{}},
    animations:{hello:{events:[{name:'ring'},{time:.5,name:'ring',int:7,volume:.6,balance:.2},{time:1,name:'quiet'}]}}};
  const r=imported(s,data,{});assert.deepEqual(r.report.losses,[]);assert.equal(r.report.master,'hello');
  const events=motionEventsBetween({...s.model,animation:{...s.model.animation,loop:false}},0,1,{includeStart:true});
  assert.deepEqual(events.map(e=>e.name),['ring','ring','quiet']);
  assert.deepEqual(events[0].payload,{int:2,float:.25,string:'key',audio:'ring.ogg',volume:1,balance:0});
  assert.equal(events[1].payload.int,7);assert.equal(events[2].payload.string,'');
  const x=exportFormat(s.model,'spine-4.2');assert.deepEqual(x.data.events,data.events);assert.deepEqual(x.report.losses,[]);
  const copy=fresh();imported(copy,x.data,{});assert.deepEqual(copy.model.animation.events,s.model.animation.events);
  s.dispatch({op:'motion-event',id:'native',name:'extra',time:.6,payload:{int:9,layers:['tag'],value:{strength:3}}});
  const exported=exportFormat(documentSession(JSON.parse(JSON.stringify(s.model))).model,'spine-4.2');
  assert.ok(exported.report.losses.some(l=>l.includes('hello/native')&&l.endsWith('layers')));
  assert.ok(exported.report.losses.some(l=>l.endsWith('value')));assert.ok(exported.report.losses.some(l=>l.includes('同名')));
  assert.deepEqual(exported.data.animations.hello.events.find(e=>e.name==='extra'),{time:.6,name:'extra',int:9});
  s.dispatch({op:'undo'});s.dispatch({op:'undo'});assert.equal(s.model.animation.events,undefined);
  const occupied=fresh();occupied.dispatch({op:'motion-event',id:'existing',time:.4});
  const joined=imported(occupied,data,{});assert.equal(joined.report.master,null);assert.equal(occupied.model.animation.events[0].id,'existing');
});
test('Cubism display metadata matches independently specified shape; ranges need separate evidence',()=>{
  const s=fresh(),r=prepareImport(s.model,'cubism-cdi3',cdi,{parameters:{ParamTest:{min:-1,max:1,default:0}}});
  assert.deepEqual(r.report.requiresRanges,['NoRange']);s.dispatch(r.command);
  assert.deepEqual(exportFormat(s.model,'cubism-cdi3').data,cdi);
  s.dispatch({op:'param.set',id:'ParamTest',value:{min:-1,max:1,label:'已编辑'}});
  assert.equal(exportFormat(s.model,'cubism-cdi3').data.Parameters[0].Name,'已编辑');
  s.dispatch({op:'undo'});s.dispatch({op:'undo'});
  assert.equal(s.model.interop,undefined);
  const existing=fresh();
  existing.model.rig.parameters.ParamTest={min:1,max:20,default:7,label:'原名称',unit:'°'};
  existing.model.pose.ParamTest=12;
  existing.dispatch(prepareImport(existing.model,'cubism-cdi3',cdi).command);
  assert.deepEqual(existing.model.rig.parameters.ParamTest,{min:1,max:20,default:7,label:'测试量',unit:'°'});
  assert.equal(existing.model.pose.ParamTest,12);
});
test('Spine setup world pose, one-axis keys, discrete attachments, reopened sources and export',()=>{
  const s=fresh(),r=imported(s);
  assert.equal(r.report.bones,2);assert.equal(r.report.slots,1);assert.equal(r.report.clips,1);assert.deepEqual(r.report.losses,[]);
  const reopened=documentSession(JSON.parse(JSON.stringify(s.model))),m=reopened.model;
  const p=sample(m,.5),frame=makeSkeleton(m.rig)(p),[a,b,c,d,x,y]=frame.world.get('tip');
  const rad=Math.PI*15/180,cos=Math.cos(rad),sin=Math.sin(rad);
  assert.ok(Math.abs(a-cos)<1e-10&&Math.abs(b+sin)<1e-10&&Math.abs(c-sin)<1e-10&&Math.abs(d-cos)<1e-10);
  assert.ok(Math.hypot(x-(25+cos*8-sin*4),y-(20-sin*8-cos*4))<1e-9);
  const slot=m.rig.slots[0],choice=time=>slot.stops.findLast(k=>k.at<=sample(m,time)[slot.parameter]).choice;
  assert.equal(choice(.599),'a');assert.equal(choice(.6),'b');assert.notEqual(choice(1),'a');
  const out=exportFormat(m,'spine-4.2').data;
  assert.ok(out.bones[0].length===0&&out.bones[0].x===5&&out.bones[0].y===10);
  assert.deepEqual(out.slots,source.slots);
  assert.equal(out.skins[0].attachments.looks.b.path,'paper');
  const keys=out.animations.turn.bones;
  assert.equal(keys.base.rotate.at(-1).value,30);
  assert.equal(keys.tip.translatex.at(-1).value,4);assert.equal(keys.tip.translatey.at(-1).value,8);
  assert.equal(out.animations.turn.slots.looks.attachment.at(-1).name,null);
  const again=fresh();imported(again,out);assert.deepEqual(sample(again.model,.5),p);
  reopened.dispatch({op:'undo'});assert.equal(reopened.model.rig.bones,undefined);
});
test('native smooth curve exports absolute Spine 4.2 cubic coordinates; unsupported fields are reported',()=>{
  const s=fresh();imported(s);const p=s.model.rig.bones[0].drivers.angle[0].parameter;
  s.dispatch({op:'track',name:p,keys:[[0,0,'smooth'],[1,-30]]});
  const ex=exportFormat(s.model,'spine-4.2').data;
  assert.deepEqual(ex.animations.turn.bones.base.rotate[0].curve,[1/3,0,2/3,30]);
  const r=fresh();imported(r,ex);assert.ok(Math.abs(sample(r.model,.25)[p]+4.8)<1e-6);
  const broken=structuredClone(source);broken.bones[1].scaleX=2;broken.animations.turn.drawOrder=[{time:.5}];
  const info=imported(fresh(),broken).report;
  assert.equal(info.bones,1);assert.equal(info.slots,0);
  assert.ok(info.losses.some(e=>e.includes('drawOrder')));assert.ok(info.losses.some(e=>e.includes('骨链')));
});

test('Spine export reports the affected bone, affine inheritance and each unmapped driver',()=>{
  const s=fresh();imported(s);const b=s.model.rig.bones[1];
  Object.assign(b,{scaleX:1.2,scaleY:.8,shear:10,inherit:'orthogonal'});
  b.drivers.shear=[{parameter:'fold',gain:1}];b.drivers.scaleX=[{parameter:'wide',gain:1}];
  const {losses}=exportFormat(s.model,'spine-4.2').report;
  for(const channel of ['scaleX','scaleY','shear','inherit'])assert.ok(losses.some(line=>line.startsWith('tip/'+channel)));
  assert.ok(losses.some(line=>line.includes('tip/scaleX 的驱动 wide')));
  assert.ok(losses.some(line=>line.includes('tip/shear 的驱动 fold')));
});

test('Spine export names each unsupported outfit, material linkage and attachment feature',()=>{
  const s=fresh();imported(s);
  const fields=['outfits','outfitStack','meshLinks','attachments','deformers','sharedEdges'];
  for(const field of fields)s.model.rig[field]=['fixture'];
  const {losses}=exportFormat(s.model,'spine-4.2').report;
  for(const field of fields)assert.ok(losses.some(line=>line.startsWith('原生 '+field+'（')));
});
