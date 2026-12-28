import test from 'node:test';
import assert from 'node:assert/strict';
import {findItems} from './ai-query.mjs';
import {blankProject} from './project-settings.mjs';
import {documentSession} from './model.mjs';
import {prepareEdit} from './ai-task.mjs';

const pair={contours:'ring',pair:[0,1]};
function sample(d='M0 0H20V20H0Z M6 6V14H14V6Z'){
  const m=blankProject('镶边',100,100);
  m.source.svg.push(['path',{d,id:'ring',transform:'translate(50 10) scale(-2 3)'}]);
  return m;
}
const key={id:'ring',points:{kind:'point',region:[21,27,2,26],counts:[2],by:[-16,0],
  key:{parameter:'push',at:1,create:true}}};
const plan={paint:[key],keys:{params:{push:[[0,0,'linear'],[1,1]]}}};

test('子路径按原画位置查，镜像与非等比缩放按画布测量，主轴定位首次穿出和最窄点',()=>{
  const m=sample(),s=documentSession(m),{draft}=prepareEdit(s,plan);
  const first=findItems(m,{contours:'ring',region:[20,22,4,7],limit:1});
  assert.equal(first.next,1);
  assert.deepEqual(first.rows,[[0,0,4,true,10,10,40,60]]);
  const second=findItems(m,{contours:'ring',cursor:first.next});
  assert.deepEqual(second.rows,[[1,5,9,true,22,28,16,24]]);
  const values=[0,.5,.75,.875,1],expected=['inside','inside','edge','outside','outside'];
  const sweep=findItems(draft.model,{...pair,parameter:'push',values});
  for(const q of [sweep,findItems(draft.model,{...pair,times:values})]){
    assert.deepEqual(q.rows.map(r=>r[1]),[12,4,0,-2,-4]);
    assert.deepEqual(q.rows.map(r=>r[2]),expected);
    assert.ok(q.rows.every(r=>r[3]));
    assert.equal(q.worst.value,1);
    assert.equal(q.worst.point[0],6);
    assert.equal(q.firstOutside,.875);
  }
  assert.deepEqual(s.model,m);
});

test('直线段两端在内部仍会穿过凹口，长边中途的越界不得漏报',()=>{
  const m=sample('M0 0H20V20H12V8H8V20H0Z M3 3V14H17V3Z');
  const q=findItems(m,pair);
  assert.equal(q.rows[0][2],'outside');
  assert.ok(Math.abs(q.rows[0][1]+4)<.03);
  assert.equal(q.worst.segments[1],11);
  assert.ok(Math.abs(q.worst.point[0]-30)<.03);
});

test('曲线、圆弧与贴边容差。请求检查才阻止写入，混合参数验收仍能准确计数',()=>{
  const art=sample('M0 10A10 10 0 1 0 20 10A10 10 0 1 0 0 10Z M5 10Q10 2 15 10 Q10 18 5 10Z');
  const hole=findItems(art,{...pair,tolerance:.02});
  assert.equal(hole.rows[0][2],'inside');
  assert.ok(Math.abs(hole.rows[0][1]-10)<.02);
  const s=documentSession(sample()),original=structuredClone(s.model);
  for(const times of [[0,1],[.75],[.5]]){
    assert.throws(()=>prepareEdit(s,{...plan,expect:[{...pair,times,minGap:5}]}),
      e=>e.at==='expect[0].contours'&&/间距/.test(e.message));
    assert.deepEqual(s.model,original);
  }
  const expect=[{...pair,times:[0,.5],minGap:3.9},{at:.5,values:{push:.5}}];
  assert.equal(prepareEdit(s,{...plan,expect}).result.verified,3);
});

test('拒绝开放、退化、不存在的轮廓和混用坐标来源',()=>{
  assert.throws(()=>findItems(sample('M0 0L10 1L20 0 M1 1h1v1Z'),pair),/闭合/);
  assert.throws(()=>findItems(sample('M0 0L10 0L20 0Z M1 1h1v1Z'),pair),/退化/);
  for(const bad of [{pair:[1,1]},{pair:[1,2]},{tolerance:0},{times:[1],parameter:'p',values:[0]},{parameter:'bad',values:[0]}])
    assert.throws(()=>findItems(sample(),{...pair,...bad}));
});

test('原画包含候选只报最近一层，允许跨页，包围盒重合但跨凹口的不算',()=>{
  const nested=true,m=sample('M0 0H20V20H0Z M4 4V16H16V4Z M6 6H14V14H6Z');
  const query={contours:'ring',nested,region:[26,32,2,5]};
  assert.deepEqual(findItems(m,query).pairs,[[0,1,8,'inside',true],[1,2,4,'inside',true]]);
  assert.deepEqual(findItems(m,{...query,cursor:2,limit:1}).pairs,[[1,2,4,'inside',true]]);
  assert.deepEqual(findItems(sample('M0 0H20V20H12V8H8V20H0Z M3 3V14H17V3Z'),query).pairs,[]);
  assert.deepEqual(findItems(sample('M0 0H20V20H0Z M0 6H14V14H0Z'),query).pairs,[[0,1,0,'edge',false]]);
  assert.throws(()=>findItems(m,{...query,nested:1}),/nested/);
});

test('多件原画按请求顺序给出可切段号，跨图层翻页不再数 M 和 Z',()=>{
  const m=sample();
  m.source.svg.push(['path',{id:'top',d:'M10 0h4v6h-4z M3 7h3v4'}]);
  const q={ids:['top','ring'],contours:true,limit:3};
  const first=findItems(m,q);
  assert.equal(first.total,4);
  assert.deepEqual(first.cols,['id','contour','firstDraw','lastDraw','closedZ','box']);
  assert.deepEqual(first.rows,[
    ['top',0,1,3,true,[10,0,4,6]],['top',1,6,7,false,[3,7,3,4]],
    ['ring',0,1,3,true,[10,10,40,60]]]);
  const page=findItems(m,{...q,cursor:first.next});
  assert.deepEqual(page.rows,[['ring',1,6,8,true,[22,28,16,24]]]);
  assert.equal(page.next,undefined);
  const inner=findItems(m,{...q,region:[26,32,2,5]});
  assert.deepEqual(inner.rows,[first.rows[2],page.rows[0]]);
  assert.deepEqual(findItems(m,{contours:'ring',segments:[6,7]}).local,[[6,6],[14,14]]);
  assert.throws(()=>findItems(m,{contours:'ring',segments:[6,9]}),/6–8/);
});

test('多件轮廓不会略过缺件、非路径或重复目标',()=>{
  const m=sample();
  m.source.svg.push(['circle',{id:'eye',r:'4'}]);
  const read=(ids,options)=>findItems(m,{ids,contours:true,...options});
  for(const ids of [[],['ring','ring'],['missing'],['ring','eye'],undefined])assert.throws(()=>read(ids),/ID/);
  for(const extra of [{nested:true},{pair:[0,1]},{limit:25},{segments:[2,4]}])
    assert.throws(()=>read(['ring'],extra));
});
