import test from 'node:test';
import assert from 'node:assert/strict';
import {findItems} from './ai-query.mjs';
import {documentSession} from './model.mjs';
import {expressionLesson} from './example-expression.mjs';
import {blankProject} from './project-settings.mjs';
import {prepareEdit} from './ai-task.mjs';

const box=(id,extra={})=>['rect',{id,width:'100',height:'100',...extra}];
const group=(id,...children)=>['g',{id},...children];
const rows=r=>r.rows.map(row=>({...r.common,...Object.fromEntries(r.cols.map((key,i)=>[key,row[i]]))}));

function draft(...children){
  const svg=['svg',{},['defs',{},box('unused')],...children];
  return {source:{svg},view:[0,0,500,500],rig:{eyes:[]},animation:{},revision:0};
}

function layers(){
  return draft(group('wrapper',box('base'),group('actor',box('coat',{width:'66'}),
    group('arm',box('sleeve',{x:'58',width:'22'}),box('hand',{x:'80',width:'20'})))));
}

test('穿过唯一外包装，分层下钻。只根据原画框和先后次序给出大衬底线索',()=>{
  const model=layers(),before=structuredClone(model);
  const root=findItems(model,{parts:true});
  assert.equal(root.parts,'wrapper');
  assert.deepEqual(rows(root).map(row=>[row.id,row.candidate]),[['base',true],['actor',true]]);
  assert.deepEqual(root.behind,['base']);
  const arm=findItems(model,{parts:'arm'});
  assert.deepEqual(arm.behind,['base']);
  assert.deepEqual(rows(arm).map(r=>r.id),['sleeve','hand']);
  assert.equal(findItems(model,{ids:['arm'],detail:true}).items[0].candidate,undefined);
  assert.deepEqual(model,before);
  assert.equal(findItems(draft(box('fill'),box('ink')),{parts:true}).behind,undefined);
  assert.equal(findItems(draft(box('small',{width:'40'}),box('outside'),box('other')),{parts:true}).behind,undefined);
  assert.equal(findItems(draft(box('a',{width:'30'}),box('b',{width:'40'}),box('top')),{parts:true}).behind,undefined);
});

test('继承、后代、已有绑定和隐藏提示均不能误报为干净部件',()=>{
  const model=layers();
  model.rig.skins=[{id:'glove',target:'hand',weights:{wrist:1}},{id:'paper',target:'base'}];
  const actor=findItems(model,{parts:'actor'});
  assert.equal(actor.behind,undefined);
  assert.equal(rows(actor)[1].boundBelow,1);
  assert.equal(rows(actor)[1].candidate,false);
  assert.deepEqual(rows(findItems(model,{parts:'arm'}))[1].binding,['skin','glove']);
  model.rig.skins=[{id:'whole',target:'actor'}];
  const hand=rows(findItems(model,{parts:'arm'}))[1];
  assert.deepEqual(hand.binding,['skin','whole','actor']);
  assert.equal(hand.candidate,false);
  model.source.svg[3][2][1].style='opacity:0!important';
  const root=findItems(model,{parts:true});
  assert.equal(rows(root)[0].hiddenHint,true);
  assert.equal(rows(root)[0].candidate,false);
  assert.equal(root.behind,undefined);
});

test('匿名组按可选 ID 提升，未命名笔画、定义、变换和区域按原画度量',()=>{
  const art=draft(['g',{transform:'translate(15 20) scale(2)'},box('a'),box('b',{x:'120'}),box(undefined)],
    box('gone',{display:'none'}));
  const hit=findItems(art,{parts:true,region:[255,20,200,200],inside:true});
  assert.equal(hit.unnamed,1);
  assert.deepEqual(rows(hit),[{id:'b',tag:'rect',region:[255,20,200,200],candidate:true}]);
  assert.equal(findItems(art,{parts:true}).total,2);
  assert.equal(findItems(draft(box(undefined)),{parts:true}).unnamed,1);
  assert.equal(findItems(draft(),{parts:true}).total,0);
});

test('CSS 控制几何或无法测量时标记复核，区域筛选仍报告漏项',()=>{
  const art=draft(['style',{},'#css{transform:scale(2)}'],box('css'),box('free'));
  const page=findItems(art,{parts:true});
  assert.equal(page.css,true);
  assert.equal(rows(page)[0].candidate,false);
  assert.match(rows(page)[0].check,/CSS/);
  const area=findItems(art,{parts:true,region:[0,0,100,100]});
  assert.equal(area.unresolved.id,'css');
  assert.equal(rows(area)[0].id,'free');
});

test('分页、类型和排他参数受限，不能混淆组与叶节点',()=>{
  const model=draft(...Array.from({length:49},(_,i)=>box('layer'+i)));
  assert.equal(findItems(model,{parts:true}).next,48);
  assert.equal(rows(findItems(model,{parts:true,cursor:48}))[0].id,'layer48');
  for(const bad of [{parts:''},{parts:false},{parts:'layer1'},{parts:'unused'},{parts:'absent'},
    {q:'x'},{ids:['layer1']},{tag:'path'},{ends:true},{kind:'bones'},{inside:true},{detail:true},
    {cursor:-1},{limit:49},{region:[0,0,0,0]}]){
    assert.throws(()=>findItems(model,{parts:true,...bad}));
  }
});

test('框住一个完整组时无须预知 ID。多组相交不混入祖孙同绑',()=>{
  const model=layers(),region=[57,0,44,100];
  const arm=findItems(model,{parts:true,region,inside:true});
  assert.equal(arm.parts,'arm');
  assert.deepEqual(rows(arm).map(r=>r.id),['sleeve','hand']);
  assert.deepEqual(arm.behind,['base']);
  const next=findItems(model,{parts:'actor',region,inside:true});
  assert.deepEqual(rows(next).map(r=>r.id),['arm']);
  const all=findItems(model,{parts:true,region:[0,0,100,100],inside:true});
  assert.deepEqual(rows(all).map(r=>r.id),['base','actor']);
  model.rig.skins=[{id:'whole',target:'arm'}];
  const bound=findItems(model,{parts:true,region,inside:true});
  assert.deepEqual(rows(bound)[0].binding,['skin','whole']);
  assert.equal(rows(bound)[0].candidate,false);
});

test('将一页候选交给刚体绑定，原稿重开后查出实际归属，撤销恢复候选',()=>{
  const art=blankProject('短袖',200,200),query={parts:true,region:[57,0,44,100],inside:true};
  art.source.svg.push(layers().source.svg[3]);
  const s=documentSession(art);
  const page=()=>rows(findItems(s.model,query));
  const targets=page().filter(r=>r.candidate).map(r=>r.id);
  assert.deepEqual(targets,['sleeve','hand']);
  s.dispatch(prepareEdit(s,{rig:[{id:'wave',root:[65,50],targets}]}).command);
  const reopened=documentSession(JSON.parse(JSON.stringify(s.model)));
  assert.deepEqual(rows(findItems(reopened.model,query)).map(r=>r.binding),
    [['skin','wave.sleeve'],['skin','wave.hand']]);
  reopened.dispatch({op:'undo'});
  assert.deepEqual(rows(findItems(reopened.model,query)).filter(r=>r.candidate).map(r=>r.id),targets);
});

test('查琥珀的匿名眼白和外圈，单次命名装配双眼，保存重开与撤回恢复原有节点',()=>{
  const model=expressionLesson(undefined,{gold:true}),s=documentSession(model);
  const before=structuredClone(model.source),identify=[],eyes={};
  for(const n of [0,1]){
    const parent='eye'+n,white='white'+n,rim='rim'+n;
    const result=findItems(model,{parts:parent,unnamed:true});
    assert.equal(result.total,2);
    const [outer,inner]=rows(result);
    assert.deepEqual([outer.fill,inner.fill],['#472841','#fffefa']);
    identify.push({parent,tag:inner.tag,at:inner.at,id:white},{parent,tag:outer.tag,at:outer.at,id:rim});
    eyes[parent]={white,rim,iris:'iris'+n};
  }
  const request={revision:model.revision,identify,head:{eyes,gaze:[4,2]}};
  const trial=prepareEdit(s,request);
  assert.deepEqual(model.source,before);
  s.dispatch(trial.command);
  assert.throws(()=>prepareEdit(s,request),/版本冲突/);
  const reopened=documentSession(JSON.parse(JSON.stringify(model)));
  assert.equal(findItems(model,{parts:'eye0',unnamed:true}).total,0);
  assert.deepEqual(reopened.model.rig.eyes.map(e=>e.aperture),['white0','rim0','white1','rim1']);
  assert.deepEqual(reopened.model.rig.gazes.map(e=>e.surface),['eye0','eye1']);
  reopened.dispatch({op:'undo'});
  assert.deepEqual(reopened.model.source,before);
  assert.ok(!reopened.index.has('white0'));
  reopened.dispatch({op:'redo'});
  assert.deepEqual(reopened.model.source,model.source);
});

test('匿名路径按元素计数，分页保持位置。错误目标、跨层、重复和空路径整批回滚',()=>{
  const m=blankProject('匿名',256,180);
  m.source.svg.push(group('arm',' ',['g',{transform:'translate(20 5)'},
    ['circle',{r:'6'}],['rect',{width:40,height:20}],group('inner',box('knob'))]));
  const s=documentSession(m),before=structuredClone(m),query={parts:'arm',unnamed:true,limit:1};
  const first=findItems(m,query),[other]=rows(findItems(m,{...query,cursor:first.next}));
  assert.deepEqual(other,{tag:'rect',at:[0,1],region:[20,5,40,20],fill:null,stroke:null});
  assert.equal(findItems(m,{...query,region:[40,10,5,5]}).total,1);
  assert.throws(()=>findItems(m,{...query,unnamed:1}),/布尔/);
  const good={op:'identify',parent:'arm',at:[0,1],tag:'rect',id:'cloth'};
  for(const bad of [{id:'arm'},{tag:'ellipse'},{at:[0,2,0]},{at:[1]},{at:[]},{at:[-1]},{at:['1']}]){
    assert.throws(()=>s.dispatch({...good,...bad}));
    assert.deepEqual(m,before);
  }
  assert.throws(()=>s.dispatch({op:'batch',commands:[good,{...good,id:'again'}]}),/已经命名/);
  assert.deepEqual(m,before);
  assert.ok(!s.index.has('cloth'));
  const result=prepareEdit(s,{identify:[{parent:'arm',at:[0,1],tag:'rect',id:'cloth'}],paint:[{id:'cloth',attrs:{fill:'#206b54'}}]});
  s.dispatch(result.command);
  assert.equal(s.index.get('cloth')[1].fill,'#206b54');
});

test('匿名原稿的根级元素可直接按回执定位，改名后仍能找第二片',()=>{
  const m=blankProject('根级',80,80);
  m.source.svg.push(['circle',{r:'4'}],['ellipse',{rx:'2',ry:'6'}]);
  const s=documentSession(m),request={parts:true,unnamed:true};
  const found=findItems(m,request);
  const [disk]=rows(found);
  s.dispatch({op:'identify',at:disk.at,id:'disk',tag:disk.tag});
  assert.equal(s.index.get('disk')[0],'circle');
  const [oval]=rows(findItems(m,request));
  assert.deepEqual(oval.at,rows(found)[1].at);
});
