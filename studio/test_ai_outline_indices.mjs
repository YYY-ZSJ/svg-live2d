import assert from 'node:assert/strict';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {readSource} from './face-plan.mjs';
import {nativeGuide} from './ai-native-guide.mjs';
import {documentSession} from './model.mjs';
import {blankProject} from './project-settings.mjs';
import {prepareEdit} from './ai-task.mjs';
import {findItems} from './ai-query.mjs';

function pair(d='M0 0C3 4 3 4 9 0s5 6 10 0'){
  const model=blankProject('双层',160,128);
  model.source.svg.push(['g',{id:'sleeve',transform:'translate(80 20) scale(-2 3)'},
    ['path',{id:'ink',d}],['path',{id:'edge',d,transform:'scale(.5 2)'}]]);
  return documentSession(model);
}

const ids=['ink','edge'];
function read(model,indices,pose){
  return findItems(model,{ids,points:{space:'svg',indices,pose}}).items.map(r=>r.points);
}

const shift=(indices,by,key)=>({ids,points:{indices,by,key}});
const tilt={parameter:'tilt',at:1,create:[-1,1]};

test('按查得的点号分开两个重合柄，在父级镜像和不等比缩放下写入不同层及正负键',()=>{
  const s=pair(),before=structuredClone(s.model);
  const [initial]=read(s.model,[2,1,0]);
  assert.deepEqual(initial[0].slice(3),initial[1].slice(3));
  const indices=initial.slice(0,2).map(p=>p[0]);
  const paint=[shift(indices,[[4,-6],[-8,12]],tilt),
    shift([2],[-6,3],{parameter:'tilt',at:-1}),shift(indices,[2,6],{parameter:'bob',at:1,create:true})];
  const {draft,command}=prepareEdit(s,{revision:0,paint,values:{tilt:-.5,bob:.25}});
  assert.deepEqual(s.model,before);
  assert.deepEqual(draft.model.source,before.source);
  const [ink,edge]=draft.model.rig.outlines;
  assert.deepEqual(ink.refs,[[1,'c2'],[1,'c1']]);
  assert.deepEqual(ink.keys[1].value.offsets,[[-2,-2],[4,4]]);
  assert.deepEqual(edge.keys[1].value.offsets,[[-4,-1],[8,2]]);
  s.dispatch(command);
  const copy=documentSession(JSON.parse(JSON.stringify(s.model)));
  for(const tilt of [-1,-.25,0,.5,1])for(const bob of [0,.25,1]){
    const posed=read(copy.model,[2,1,0],{tilt,bob});
    for(const [i,base] of read(before,[2,1,0]).entries()){
      const dx=tilt<0?tilt*6:tilt*4,dy=tilt<0?-tilt*3:tilt*-6;
      const forward=Math.max(0,tilt);
      base[0][3]+=dx+bob*2;base[0][4]+=dy+bob*6;
      base[1][3]+=-8*forward+bob*2;base[1][4]+=12*forward+bob*6;
      assert.deepEqual(posed[i],base);
    }
  }
  copy.dispatch({op:'undo'});
  assert.deepEqual(copy.model.rig,before.rig);
  assert.deepEqual(copy.model.source,before.source);
  copy.dispatch({op:'redo'});
  assert.deepEqual(copy.model.rig,s.model.rig);
});

test('同一层补中间键只修选点，其余点保留插值，零位移只消掉本格',()=>{
  const s=pair();
  const one=(indices,by,key)=>({id:'ink',points:{indices,by,key}});
  const apply=row=>s.dispatch(prepareEdit(s,{revision:s.model.revision,paint:[row]}).command);
  apply(one([1,2],[[2,6],[4,-6]],tilt));
  const mid={parameter:'tilt',at:.5},value=()=>s.model.rig.outlines[0].keys.map(k=>k.value.offsets);
  apply(one([1],[-4,6],mid));
  assert.deepEqual(value(),[[[2,2],[-1,-1]],[[-1,2],[-2,-2]]]);
  apply(one([1],[0,0],mid));
  assert.deepEqual(value(),[[[0,0],[-1,-1]],[[-1,2],[-2,-2]]]);
});

test('简写的反射柄可独立移动，防止同批 H 展开后旧号指向其他段',()=>{
  const s=pair('M0 0H10L12 15');
  const [base]=read(s.model,[1,2]);
  assert.deepEqual(base.map(p=>p[1]),[2,1]);
  const paint=[shift([2],[0,3])];
  const changed=prepareEdit(s,{revision:0,paint}).draft.model;
  const [actual]=read(changed,[2,1]);
  assert.deepEqual(actual.map(p=>p.slice(1)),[base[0].slice(1),[1,'end',60,23]]);
  assert.throws(()=>prepareEdit(s,{revision:0,paint:[...paint,shift([1],[2,2],tilt)]}),
    e=>e.at==='paint[1].ink.points.indices[0]'&&/同批/.test(e.message));
  const other=pair();
  const [before]=read(other.model,[4]);
  assert.equal(before[0][2],'c1');
  const pose=prepareEdit(other,{revision:0,paint:[shift([4],[4,6],tilt)]}).draft.model;
  const [after]=read(pose,[4],{tilt:.5});
  assert.deepEqual(after[0].slice(-2),[before[0][3]+2,before[0][4]+3]);
});

test('坏点、错误轴范围和层间点数不一致均可定位，不留下首层或新轴',()=>{
  const s=pair(),base=structuredClone(s.model);
  const valid=shift([1,2],[[4,2],[3,5]],tilt);
  assert.throws(()=>prepareEdit(s,{paint:[valid]}),e=>e.at==='paint[0].points.indices');
  assert.throws(()=>prepareEdit(s,{revision:1,paint:[valid]}),/版本冲突/);
  function reject(changes,at){
    const points={...valid.points,...changes};
    assert.throws(()=>prepareEdit(s,{revision:0,paint:[{ids,points}]}),e=>e.at==='paint[0].'+at);
    assert.deepEqual(s.model,base);
  }
  for(const create of [null,'true',[-2],[1,2],[-2,-1],[0,0],[1,-1],[0,Infinity],[-1,2,3]])
    reject({key:{...tilt,create}},'points.key');
  for(const indices of [[],null])reject({indices},'points');
  for(const indices of [[1,1],[1,-1],[1,.25],[1,'2']])reject({indices},'points.indices[1]');
  for(const by of [null,[[1,2]],[[1,2],[1,2],[1,2]]])reject({by},'points');
  for(const changes of [{region:[0,0,4,4]},{regions:[]},{counts:[1,1]}])reject(changes,'points');
  reject({indices:[1,30]},'ink.points.indices[1]');
  reject({kind:'point'},'ink.points.indices[0]');
  reject({by:[[1,2],[NaN,1]]},'points.by[1]');
  const shorter=pair();
  shorter.dispatch({op:'attr',id:'edge',name:'d',value:'M0 0L1 1'});
  const before=structuredClone(shorter.model);
  assert.throws(()=>prepareEdit(shorter,{revision:1,paint:[valid]}),e=>e.at==='paint[0].edge.points.indices[1]');
  assert.deepEqual(shorter.model,before);
});

function brow(){
  const {file,example}=nativeGuide['outline.set'];
  const model=readSource(fileURLToPath(new URL(file,import.meta.url)));
  return {s:documentSession(model),spec:structuredClone(example)};
}

test('双轴稀疏联动只在两轴都有贡献时抬眉，返修单格和重开撤销不改另一轴',()=>{
  const {s,spec}=brow(),before=structuredClone(spec);
  const {command}=prepareEdit(s,spec);
  assert.deepEqual(spec,before);
  assert.equal(command.commands[2].value.topology,'MQ');
  s.dispatch(command);
  const read=(turn,smile)=>findItems(s.model,{ids:['browL'],
    points:{indices:[1],space:'local',pose:{turn,smile}}}).items[0].points[0].slice(3);
  for(const x of [-1,-.5,0,.25,.5,1])for(const y of [0,.25,.5,1]){
    const w=Math.max(0,x)*y;
    assert.deepEqual(read(x,y),[177+4*w,198-12*w]);
  }
  const last=nativeGuide['outline.key'].example.ops.at(-1);
  s.dispatch(prepareEdit(s,{ops:[last]}).command);
  assert.deepEqual(read(.5,.5),[178,196]);
  const reloaded=documentSession(JSON.parse(JSON.stringify(s.model)));
  assert.deepEqual(reloaded.model.rig,s.model.rig);
  reloaded.dispatch({op:'undo'});
  assert.deepEqual(reloaded.model.rig.outlines[0].keys[0].value.offsets,[[4,-12]]);
  reloaded.dispatch({op:'redo'});
  assert.deepEqual(reloaded.model.rig,s.model.rig);
});

test('自动段序只补当前修订的首次绑定，原生校验、明确字段和旧原画都受保护',()=>{
  const {s,spec}=brow(),op=spec.ops[2],original=structuredClone(s.model);
  assert.throws(()=>prepareEdit(s,{ops:spec.ops}),e=>e.at==='ops[2].value.topology'&&/revision/.test(e.message));
  const explicit=structuredClone(spec.ops);
  explicit[2].value.topology='ML';
  assert.throws(()=>prepareEdit(s,{ops:explicit}),/段序改变/);
  const change={op:'attr',id:'browL',name:'d',value:'M0 0Q1 2 3 4'};
  assert.throws(()=>prepareEdit(s,{revision:0,ops:[change,...spec.ops]}),e=>e.at==='ops[3].value.topology'&&/改稿/.test(e.message));
  assert.throws(()=>prepareEdit(s,{...spec,paint:[{id:'browL',points:{indices:[1],by:[2,0]}}]}),/改稿/);
  assert.throws(()=>prepareEdit(s,{revision:0,ops:[...spec.ops,op]}),/已有绑定/);
  assert.deepEqual(s.model,original);
  explicit[2].value.topology='MQ';
  s.dispatch(prepareEdit(s,{ops:explicit}).command);
  assert.throws(()=>prepareEdit(s,{revision:1,ops:[op]}),/已有绑定/);
  assert.throws(()=>prepareEdit(s,{revision:1,ops:[{op:'outline.remove',id:'smileBrow'},op]}),/已有绑定/);
  assert.throws(()=>s.dispatch(op),/段序改变/);
  explicit[2].value.keys[0].value.offsets=[[5,-8]];
  assert.deepEqual(prepareEdit(s,{ops:[explicit[2]]}).draft.model.rig.outlines[0].keys[0].value.offsets,[[5,-8]]);
  assert.deepEqual(s.model.rig.outlines[0].keys[0].value.offsets,[[4,-12]]);
});

test('连续补键交错换层，静态变换后重新取逆矩阵，最后删除一条仍可整体撤销',()=>{
  const s=pair();
  s.dispatch(prepareEdit(s,{revision:0,paint:[shift([1],[4,6],tilt)]}).command);
  const row=(id,at)=>({id,points:{indices:[1],by:[4,6],key:{parameter:'tilt',at}}});
  const paint=[row('ink',.25),row('edge',.5),row('ink',-.5),
    {id:'sleeve',attrs:{transform:'translate(80 20) scale(-4 6)'}},
    row('edge',.75),row('ink',.75)];
  const before=structuredClone(s.model);
  const {draft}=prepareEdit(s,{revision:1,paint});
  assert.deepEqual(s.model,before);
  const [ink,edge]=draft.model.rig.outlines;
  const offsets=f=>f.keys.map(k=>[k.at[0],...k.value.offsets[0]]);
  assert.deepEqual(offsets(ink),[[-.5,-2,2],[.25,-2,2],[.75,-1,1],[1,-2,2]]);
  assert.deepEqual(offsets(edge),[[.5,-4,1],[.75,-2,.5],[1,-4,1]]);
  const bad=[...paint,row('missing',-1)];
  assert.throws(()=>prepareEdit(s,{revision:1,paint:bad}),e=>e.at==='paint[6].missing.points');
  assert.deepEqual(s.model,before);
  const ops=[{op:'outline.remove',id:edge.id}];
  s.dispatch(prepareEdit(s,{revision:1,paint,ops}).command);
  assert.deepEqual(s.model.rig.outlines,[ink]);
  s.dispatch({op:'undo'});
  assert.deepEqual(s.model.source,before.source);
  assert.deepEqual(s.model.rig,before.rig);
});
