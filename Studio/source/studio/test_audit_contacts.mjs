import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {indexTree} from './document-read.mjs';
import {contactPlan} from './audit-contacts.mjs';
import {auditScript} from './ai-review.mjs';
import {prepareEdit} from './ai-task.mjs';
import {documentSession} from './model.mjs';
import {readSource} from './face-plan.mjs';

const read=name=>readSource(fileURLToPath(new URL('examples/find-unmatte/'+name,import.meta.url)));
const group={id:'edge',a:{target:'cloth'},b:{bone:'tie'},points:[[0,0],[1,1]]};
const pin={id:'pin',a:{bone:'tie',point:[3,4]},b:{world:[5,6]}};
const plan=(...contacts)=>contactPlan({contacts},new Set(['cloth']),{rig:{bones:[{id:'tie'}]}});

test('同位接缝与两端异位的带尾生成原有 16 点审片脚本，默认单点兼容',()=>{
  const model=prepareEdit(documentSession(read('cuff.svg')),read('turn.json')).draft.model;
  const small=read('ribbon-audit-short.json'),old=read('ribbon-audit.json'),copy=structuredClone(small);
  const spec=auditScript(model,small);
  assert.deepEqual(spec,auditScript(model,old));
  assert.equal(spec.times.length,37);
  assert.deepEqual(spec.audit.contacts,old.contacts);
  assert.deepEqual(small,copy);
  assert.deepEqual(plan(pin),{tolerance:.25,contacts:[pin]});
  assert.deepEqual(plan(),{tolerance:.25,contacts:[]});
});

test('混用单点、组容差、世界坐标和重复坐标保持顺序及独立 ID',()=>{
  const fixed={id:'stay',tolerance:0,a:{world:true},b:{target:'cloth'},points:[[5,6,1,2],[5,6,1,2]]};
  const contacts=plan(pin,fixed,{...group,b:{world:true}}).contacts;
  const stay={a:{world:[5,6]},b:{target:'cloth',point:[1,2]},tolerance:0};
  assert.deepEqual(contacts,[pin,{...stay,id:'stay0'},{...stay,id:'stay1'},
    {id:'edge0',a:{target:'cloth',point:[0,0]},b:{world:[0,0]}},
    {id:'edge1',a:{target:'cloth',point:[1,1]},b:{world:[1,1]}}]);
  assert.notEqual(contacts[3].a.point,contacts[3].b.world);
});

test('异常坐标、长度、端点、容差和未知字段在渲染前定位到输入行',()=>{
  function reject(change,field){
    assert.throws(()=>plan(pin,{...group,...change}),e=>e.at==='audit.contacts[1].'+field);
  }
  for(const points of [null,[],{},'x'])reject({points},'points');
  for(const point of [[],[1],[1,2,3],[1,2,3,4],null,[null,2],['1',2],[Infinity,0],[NaN,0],Array(2)])
    reject({points:[[1,2],point]},'points[1]');
  for(const a of [{target:'missing'},{bone:'missing'},{target:'cloth',bone:'tie'},pin.a,{world:[0,0]},{world:false},null])
    reject({a},'a');
  reject({b:{target:'cloth',point:[0,0]}},'b');
  reject({tolerance:-1},'tolerance');
  reject({tolerence:1},'tolerence');
  assert.throws(()=>plan({...pin,tolerence:0}),e=>e.at==='audit.contacts[0].tolerence');
  reject({id:' '},'id');
  assert.throws(()=>plan({...pin,b:{world:[0,NaN]}}),/接触端/);
});

test('单点名、组名和生成点名在展开前后都不能冲突',()=>{
  const first={...pin,id:'edge0'};
  const ten={...group,id:'edge1'},many={...group,points:Array(11).fill([1,2])};
  for(const entries of [[pin,pin],[group,group],[first,group],[group,first],[many,ten],[ten,many]])
    assert.throws(()=>plan(...entries),/接触名重复/);
});

function artworkContacts(contacts,attrs={},...styles){
  const svg=['svg',{},...styles,
    ['g',{transform:'translate(10 -4)',...attrs},['path',{id:'cloth',transform:'matrix(0 2 -3 0 12 17)'}]],
    ['g',{id:'ribbon',transform:'matrix(-1 0 0 1 20 2)'}]];
  const model={source:{svg},view:[-20,-20,80,80],rig:{bones:[{id:'tie'}]}};
  return contactPlan({contacts},indexTree(svg),model).contacts;
}

test('原画点穿过嵌套位移、旋转缩放和镜像，各端只在原稿里反算一次',()=>{
  const a={target:'cloth',space:'svg'},b={target:'ribbon',space:'svg'};
  const input=[
    {id:'grip',a,b,points:[[13,17],[16,21]]},
    {id:'to',a:{...a,point:[13,17]},b:{world:[13,17]}},
    {id:'tail',a:{target:'cloth',space:'local'},b,points:[[2,3,16,21]]}
  ];
  const copy=structuredClone(input),result=artworkContacts(input);
  assert.deepEqual(input,copy);
  assert.deepEqual(artworkContacts(result),result);
  assert.deepEqual(result.map(c=>c.id),['grip0','grip1','to','tail0']);
  assert.deepEqual(result[2].b,{world:[13,17]});
  for(const [i,expected] of [[2,3,7,15],[4,2,4,19],[2,3,13,17],[2,3,4,19]].entries()){
    const {a,b}=result[i];
    const points=[...a.point,...b.point??b.world];
    assert.ok(expected.every((v,j)=>Math.abs(v-points[j])<1e-10));
    assert.equal(a.target,'cloth');
    assert.equal(a.space,undefined);
  }
});

test('声明原画点时拒绝未知空间、不可逆矩阵、CSS 变换和不可测视口',()=>{
  const group={id:'fix',a:{target:'cloth',space:'svg'},b:{world:true},points:[[13,17]]};
  const rejects=e=>e.at==='audit.contacts[0].a';
  for(const a of [{target:'cloth',space:'root'},{bone:'tie',space:'svg'},{world:true,space:'svg'},
    {target:'cloth',space:'svg',bone:'tie'},{target:'cloth',space:'local',world:true}]){
    assert.throws(()=>artworkContacts([{...group,a}]),rejects);
  }
  for(const attrs of [{transform:'scale(0)'},{style:'transform:scale(2)'},{transform:'abc'}])
    assert.throws(()=>artworkContacts([group],attrs),rejects);
  const viewport=['svg',{},['svg',{id:'port',viewBox:'0 0 10 10'}]];
  const port={...group,a:{...group.a,target:'port'}};
  assert.throws(()=>contactPlan({contacts:[port]},indexTree(viewport),{source:{svg:viewport},view:[0,0,80,80],rig:{}}),rejects);
  assert.throws(()=>artworkContacts([group],{},['style',{},'#cloth {transform: rotate(20deg)}']),rejects);
  assert.throws(()=>artworkContacts([group],{transform:'scale(.125)'},['style',{},'g{translate:1px}']),rejects);
  assert.throws(()=>artworkContacts([{...group,points:[[Number.MAX_VALUE,0]]}],{transform:'scale(.1)'}),
    e=>e.at==='audit.contacts[0].points[0]');
});
