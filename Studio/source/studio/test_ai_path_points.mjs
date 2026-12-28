import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {aiGuide} from './ai-guide.mjs';
import {findItems} from './ai-query.mjs';
import {prepareEdit} from './ai-task.mjs';
import {readSource} from './face-plan.mjs';
import {documentSession} from './model.mjs';
import {pathSegments} from './path-data.mjs';
import {blankProject} from './project-settings.mjs';

function art(d='M0 0C3 4 8 9 11 12',attrs={}){
  const model=blankProject('重合笔触',300,300);
  model.source.svg.push(['g',{id:'part',transform:'translate(80,10)'},
    ['path',{id:'ink',d,...attrs}],['path',{id:'edge',d:'M0 0Q3 4 7 8'}]]);
  return model;
}
const spec={region:[82,13,2,2],kind:'handle',by:[0,2],counts:[1]};
const edit=(model,points=spec,id='ink')=>prepareEdit(documentSession(model),{paint:[{id,points}]});
const segments=model=>pathSegments(documentSession(model).inspect('ink').attrs.d);

test('短帮助可在公开样稿上执行。两层同移，保护原下睑、高光和眼角，重开一次撤销',async()=>{
  const {points:example}=await aiGuide('svg','points');
  const model=readSource(fileURLToPath(new URL('examples/face-plan.svg',import.meta.url)));
  const before=structuredClone(model.source),s=documentSession(model),{ids}=example.find;
  const {revision,items}=findItems(model,example.find);
  assert.equal(revision,example.do.revision);
  assert.deepEqual(items.map(i=>i.pointCount),example.do.paint[0].points.counts);
  assert.deepEqual(items.map(i=>i.points.length),[1,1]);
  const {draft,command}=prepareEdit(s,example.do);
  assert.deepEqual(model.source,before);
  const changed=structuredClone(model);
  changed.source.svg[1].class='new-art';
  assert.throws(()=>documentSession(changed).dispatch(command),/源指纹冲突/);
  assert.deepEqual(command.commands.map(c=>[c.op,c.name,c.id]),ids.map(id=>['attr','d',id]));
  const query=m=>findItems(m,{ids,points:{space:'svg'}}).items.map(i=>i.points);
  const expected=query(model);
  for(const row of expected)for(const p of row)if(p[2]!=='end'&&p[4]<250)p[4]+=2;
  assert.deepEqual(query(draft.model),expected);
  s.dispatch(command);
  assert.deepEqual(model,draft.model);
  const reopened=documentSession(JSON.parse(JSON.stringify(model)));
  const original=documentSession({...model,source:before});
  for(const id of ['lightL','lowerL','whiteR','upperR'])
    assert.deepEqual(reopened.index.get(id),original.index.get(id));
  reopened.dispatch({op:'undo'});
  assert.deepEqual(reopened.model.source,before);
  reopened.dispatch({op:'redo'});
  assert.deepEqual(reopened.model.source,model.source);
  assert.throws(()=>reopened.dispatch(command),/版本冲突/);
});

test('按原画旋转、翻转和非等比缩放逆算位移。不同画层各自变换',()=>{
  const m=art(undefined,{transform:'rotate(90) scale(-2 3)'});
  const ids=['ink','edge'],points={...spec,region:[67,3,17,12],by:[-3,-2],counts:[1,1]};
  const {draft}=prepareEdit(documentSession(m),{paint:[{ids,points}]});
  const rows=findItems(draft.model,{ids,points:{kind:'handle'}}).items;
  assert.deepEqual(rows[0].points[0].slice(-2),[65,2]);
  assert.deepEqual(rows[1].points[0].slice(-2),[80,12]);
  assert.deepEqual(segments(draft.model)[1].c2,[8,9]);
});

test('在同批中按行取得前一次变换和最新轮廓，后续属性、样式不被覆盖',()=>{
  const m=art(),s=documentSession(m),before=structuredClone(m);
  const paint=[
    {id:'part',attrs:{transform:'translate(0 5)'}},
    {id:'ink',attrs:{d:'M0 0Q10 12 3 5'}},
    {id:'ink',points:{...spec,region:[9,16,2,2]}},
    {id:'ink',points:{...spec,region:[10,19,1,1],by:[-4,1]}},
    {id:'ink',attrs:{stroke:'#123'},style:{opacity:'.5'}}
  ];
  const {draft}=prepareEdit(s,{paint});
  assert.deepEqual(segments(draft.model)[1].q,[6,15]);
  const attrs=documentSession(draft.model).inspect('ink').attrs;
  assert.equal(attrs.stroke,'#123');assert.equal(attrs.opacity,'.5');
  assert.deepEqual(m,before);
  assert.throws(()=>prepareEdit(s,{paint:[...paint,{id:'ink',points:spec}]}),
    e=>e.at==='paint[5].ink.points'&&/命中 0/.test(e.message));
  assert.deepEqual(m,before);
});

test('相对路径只推框内柄，原有 S/T 的反射柄保留，直接选中隐式柄也可改',()=>{
  const d='m0 0c2 3 4 5 6 7s4 4 9 8q2 3 4 4t3 3z',m=art(d);
  const before=segments(m);
  const {draft}=edit(m,{...spec,region:[83,14,15,14],by:[0,-1],counts:[4]});
  const after=segments(draft.model);
  assert.deepEqual(after[1].c1,before[1].c1);
  assert.deepEqual(after[1].c2,[4,4]);
  assert.deepEqual(after[2].c1,[8,8]);
  assert.deepEqual(after[2].c2,[10,10]);
  assert.deepEqual(after[3].q,[17,17]);
  assert.deepEqual(after[4].q,before[4].q);
  assert.equal(after[4].command,'q');
  assert.deepEqual(after.map(s=>s.end),before.map(s=>s.end));
  const isolated=segments(edit(m,{...spec,region:[84,15,1,1]}).draft.model);
  assert.equal(isolated[2].command,'c');
  assert.deepEqual(isolated[2].c1,before[2].c1);
});

test('复合相对子路径保留未选点，闭合回新起点，弧参数和后续 H/V 均不牵连',()=>{
  const m=art('m1 2h4v3a8 4 15 1 0 2 3z m20 20s1 2 3 4');
  const {draft}=edit(m,{...spec,region:[81,12,1,1],kind:'point',by:[3,4]});
  const a=segments(m),b=segments(draft.model);
  assert.equal(b[1].command,'l');
  assert.deepEqual(b[0].end,[4,6]);
  assert.deepEqual(b[4].end,b[0].end);
  assert.deepEqual(b[3].arc,a[3].arc);
  for(const i of [1,2,3,5,6])assert.deepEqual(b[i].end,a[i].end);
  const first=edit(art('m1 2s1 2 3 4'),{...spec,region:[81,12,1,1],kind:'point'});
  assert.deepEqual(segments(first.draft.model)[1].c1,[1,2]);
  const far=edit(art('M0 0l1 1'),{...spec,region:[80,10,.5,.5],kind:'point',by:[1e16,0]});
  assert.deepEqual(segments(far.draft.model)[1].end,[1,1]);
});

test('窄框按未取整原画坐标判定。整批跨 24 点分页，逐点写入和短指令同画',()=>{
  const m=art('M1.0000004 2'+Array.from({length:27},(_,i)=>'L'+i+' 0').join(''));
  const points={region:[80,10,26,1],counts:[27],by:[0,.5]};
  const {draft}=edit(m,points),s=documentSession(m);
  assert.deepEqual(segments(draft.model)[0].end,[1.0000004,2]);
  s.dispatch({op:'batch',commands:Array.from({length:27},(_,i)=>({op:'point',id:'ink',index:i+1,x:i,y:.5}))});
  assert.deepEqual(s.model.source,draft.model.source);
  assert.throws(()=>edit(art('M1.0000004 2'),{region:[80,10,1,2],by:[0,2],counts:[1]}),/命中 0/);
});

test('漏项、重复、非路径、旧版本、无效参数与混用均不得改稿',()=>{
  const m=art(),s=documentSession(m),before=structuredClone(m);
  const run=row=>prepareEdit(s,{paint:[row]});
  for(const v of [null,{},false,...[{region:undefined},{region:[0,0,-1,3]},{region:[1e308,0,1e308,1]},
    {by:[0,0]},{by:[0,Infinity]},{by:[1]},{by:[0,Number.MIN_VALUE]},{kind:'c1'},{counts:undefined},{counts:[]},
    {counts:[1,1]},{counts:[0]},{counts:[1.5]},{counts:[2]},{limit:1}].map(p=>({...spec,...p}))])
    assert.throws(()=>run({id:'ink',points:v}));
  for(const attrs of [{attrs:{d:'M0 0'}},{style:{fill:'red'}},{unmatte:'#fff'}])
    assert.throws(()=>run({id:'ink',points:spec,...attrs}),/分行/);
  assert.throws(()=>run({ids:['ink','ink'],points:spec}),/重复/);
  assert.throws(()=>run({id:'ink',points:{...spec,region:[]}}),e=>e.at==='paint[0].points'&&/region/.test(e.message));
  assert.throws(()=>edit(art('M1 1',{transform:'translate(1e16,0)'}),
    {region:[1e16,10,100,2],by:[.125,0],counts:[1]}),/可表示范围/);
  for(const id of ['part','absent'])assert.throws(()=>run({id,points:spec}),/path/);
  assert.throws(()=>run({ids:['ink','edge'],points:{...spec,counts:[1,2]}}),
    e=>e.at==='paint[0].edge.points'&&/命中 1/.test(e.message));
  assert.throws(()=>prepareEdit(s,{revision:1,paint:[{id:'ink',points:spec}]}),/版本冲突/);
  assert.deepEqual(m,before);
});

test('隐藏、退化、CSS 或其他实例共享几何不能静默改稿',()=>{
  for(const [attrs,error] of [[{display:'none'},/隐藏/],[{transform:'scale(0)'},/退化/],
    [{style:'transform:rotate(10deg)'},/CSS/],[{style:'d:path("M0 0")'},/CSS/]])
    assert.throws(()=>edit(art(undefined,attrs)),error);
  for(const ref of ['#ink','#part','#%69nk']){
    const m=art();m.source.svg.push(['use',{id:'copy','xlink:href':ref}]);
    assert.throws(()=>edit(m),/复用/);
  }
});

test('多框只计数。原稿同一位置的两层同步移动，第一框移到第二框时不会再选一次',()=>{
  const m=art(),ids=['ink','edge'],regions=[[79,9,2,2],[82,13,2,2]];
  const {items}=findItems(m,{ids,points:{regions}});
  const counts=items.map(i=>i.pointCounts);
  assert.deepEqual(counts,[[1,1],[1,1]]);
  assert.ok(items.every(i=>!i.points&&i.overlap===0));
  const points={regions,counts,by:[[3,4],[-2,1]]};
  const {draft}=prepareEdit(documentSession(m),{paint:[{ids,points}]});
  const s=segments(draft.model);
  assert.deepEqual([s[0].end,s[1].c1,s[1].c2],[[3,4],[1,5],[8,9]]);
  const keyed={...points,key:{parameter:'shade',at:1,create:true}};
  const b=prepareEdit(documentSession(m),{paint:[{ids,points:keyed}]}).draft.model;
  for(const item of b.rig.outlines)assert.deepEqual(item.keys[0].value.offsets,points.by);
  assert.deepEqual(b.source,m.source);
  const query={ids,points:{pose:{shade:.5},space:'svg'}};
  for(const row of findItems(b,query).items)
    assert.deepEqual(row.points.slice(0,2).map(p=>p.slice(-2)),[[81.5,12],[82,14.5]]);
});

test('多框重叠、漏选或混用字段时明确报错，整组都不写',()=>{
  const m=art(),ids=['ink'],regions=[[79,9,5,6],[83,14,4,7]];
  const {items:[row]}=findItems(m,{ids,points:{regions,kind:'handle'}});
  assert.deepEqual(row.pointCounts,[1,1]);
  assert.equal(row.overlap,1);
  const points={regions,counts:[[1,1]],by:[[4,4],[2,2]],kind:'handle'};
  assert.throws(()=>edit(m,points),/regions\[0\].*regions\[1\]/);
  const split=[[79,9,5,6],[85,15,4,7]];
  assert.throws(()=>edit(m,{...points,regions:split,counts:[[1,2]]}),/regions\[1\] 命中 1/);
  for(const bad of [{region:split[0]},{regions:[]},{counts:[1,2]},{by:[2,3]},{regions:split,by:[[1,1],[0,0]]}])
    assert.throws(()=>edit(m,{...points,...bad}));
  for(const bad of [{regions:[]},{regions:Array(25).fill(split[0])},{regions,region:regions[0]},{regions,pose:{}},{regions,limit:1}])
    assert.throws(()=>findItems(m,{ids,points:bad}));
  assert.deepEqual(m,art());
});

test('分区移点的短帮助可在工作坊原稿执行，两个区共五柄各有不同幅度',async()=>{
  const {regions:example}=await aiGuide('svg','regions');
  const m=readSource(fileURLToPath(new URL('examples/face-plan.svg',import.meta.url)));
  const {items}=findItems(m,example.find);
  const [{points}]=example.do.paint;
  assert.deepEqual(items.map(i=>i.pointCounts),points.counts);
  assert.ok(items.every(i=>i.overlap===0));
  const {draft}=prepareEdit(documentSession(m),example.do);
  const {regions,...query}=example.find.points;
  for(const id of example.find.ids){
    const one={ids:[id],points:{...query,region:[160,242,68,8],space:'svg'}};
    const before=findItems(m,one).items[0].points;
    const after=findItems(draft.model,{...one,points:{...one.points,pose:{lid:1}}}).items[0].points;
    assert.deepEqual(after.map((p,i)=>Math.round(p[4]-before[i][4])),id==='whiteL'?[3,7]:[3,7,7]);
  }
});
