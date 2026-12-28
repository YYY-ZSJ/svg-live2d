import test from 'node:test';
import assert from 'node:assert/strict';
import {blankProject} from './project-settings.mjs';
import {documentSession} from './model.mjs';
import {pointsOf} from './path-data.mjs';
import {findItems} from './ai-query.mjs';

function art(d,attrs={}){
  const model=blankProject('线笔',300,300);
  model.source.svg.push(['g',{id:'part',transform:'translate(80,10)'},
    ['path',{id:'ink',d,...attrs}],['path',{id:'edge',d:'M0 0L2 3'}]]);
  return model;
}

const query=(model,points,add={})=>findItems(model,{ids:['ink'],points,...add}).items[0];

test('与现有 points 序号一致。相对命令、平滑反射柄、弧和闭合点均可定位',()=>{
  const d='M1 2c1 5 6 4 7 2S20 10 25 12t3 5Q28 4 30 8H33V9a8 8 0 0 1 7 9Z';
  const all=pointsOf(d),m=art(d),local=query(m,{space:'local',limit:24});
  assert.deepEqual(local.points,all.map(({x,y,segment,role},i)=>[i,segment,role,x,y]));
  assert.equal(local.pointCount,all.length);
  const handles=query(m,{kind:'handle',limit:24});
  assert.deepEqual(handles.points,all.flatMap(({x,y,segment,role},i)=>role==='end'?[]:[[i,segment,role,x,y,x+80,y+10]]));
  assert.equal(query(m,{kind:'point',limit:24}).pointCount+handles.pointCount,all.length);
  assert.equal(query(m,false).points,undefined);
});

test('任意嵌套变换按原画框过滤控制柄，实际写回仍用本地坐标。撤销可复原',()=>{
  const s=documentSession(art('M1 2C3 4 8 9 11 12',{transform:'rotate(90) scale(-2 3)'}));
  const first=query(s.model,{region:[67,3,2,2]});
  assert.deepEqual(first.points,[[1,1,'c1',3,4,68,4]]);
  assert.deepEqual(query(s.model,{region:[67,3,2,2],space:'local'}).points,[[1,1,'c1',3,4]]);
  s.dispatch({op:'point',id:'ink',index:first.points[0][0],x:4,y:5});
  assert.deepEqual(query(s.model,{indices:[1],space:'svg'}).points,[[1,1,'c1',65,2]]);
  s.dispatch({op:'undo'});
  assert.deepEqual(query(s.model,{region:[67,3,2,2]}).points,first.points);
});

test('不同路径各自翻页，筛选后计数。指定序号保持请求顺序，漏项明确返回',()=>{
  const m=art('M0 0'+Array.from({length:12},(_,i)=>'L'+(i+1)+' 0').join(''));
  const first=query(m,true);
  assert.equal(first.points.length,8);
  assert.equal(first.nextPoint,8);
  assert.equal(first.pointCount,13);
  const page=query(m,{region:[82,10,5,2],cursor:2,limit:2});
  assert.deepEqual(page.points.map(p=>p[0]),[4,5]);
  assert.equal(page.pointCount,6);
  assert.equal(page.nextPoint,4);
  const tail=query(m,{region:[82,10,5,2],cursor:4,limit:2});
  assert.deepEqual(tail.points.map(p=>p[0]),[6,7]);
  assert.equal(tail.nextPoint,undefined);
  assert.deepEqual(query(m,{cursor:13}).points,[]);
  const ids=['ink','edge','absent'],r=findItems(m,{ids,points:{indices:[9,0,11],limit:2}});
  assert.deepEqual(r.items[0].points.map(p=>p[0]),[9,0]);
  assert.deepEqual(r.items[1].missingPoints,[9,11]);
  assert.equal(r.items[1].pointCount,1);
  assert.equal(r.items[1].nextPoint,undefined);
  assert.deepEqual(r.missing,['absent']);
  const paged=findItems(m,{ids,cursor:1,limit:1,points:true});
  assert.equal(paged.items[0].id,'edge');
  assert.equal(paged.items[0].pointCount,2);
});

test('隐藏和 CSS 控制时不冒充已知原画坐标，本地查询仍能与 ends 合用',()=>{
  const m=art('M0 0 L4 4',{display:'none'});
  assert.match(query(m,true).pointError,/隐藏/);
  assert.match(query(m,{space:'local',region:[0,0,10,10]}).pointError,/隐藏/);
  const local=query(m,{space:'local'},{ends:true});
  assert.deepEqual(local.points[1],[1,1,'end',4,4]);
  assert.match(local.endError,/隐藏/);
  const styled=art('M1 2',{style:'transform:rotate(20deg)'});
  assert.match(query(styled,true).pointError,/CSS/);
  const groups=findItems(m,{ids:['part','edge'],detail:'table',ends:true,points:true});
  assert.match(groups.rows[0][groups.cols.indexOf('pointError')],/path/);
  assert.deepEqual(groups.rows[1][groups.cols.indexOf('points')][1],[1,1,'end',2,3,82,13]);
  assert.equal(groups.rows[1][groups.cols.indexOf('ends')].length,1);
});

test('控制柄可在曲线包围盒外，按坐标筛选不以墨迹相交为条件',()=>{
  const m=art('M0 0C0 -90 18 9 20 10',{transform:'skewX(45)'});
  const r=query(m,{kind:'handle',region:[-11,-81,2,2]},{detail:true});
  assert.ok(r.region[1]>-80);
  assert.deepEqual(r.points,[[1,1,'c1',0,-90,-10,-80]]);
  const closed=query(art('M0 0M2 3zL2 7Z'),true);
  assert.deepEqual(closed.points.map(p=>p.slice(0,3)),[[0,0,'end'],[1,1,'end'],[2,3,'end']]);
  const empty=query(art(''),{indices:[0]});
  assert.equal(empty.pointCount,0);
  assert.deepEqual(empty.missingPoints,[0]);
});

test('无效序号和选框明确失败，窄框按未取整坐标判定',()=>{
  const m=art('M0 0L1.0000004 2');
  assert.deepEqual(query(m,{region:[80,10,1,2]}).points,[[0,0,'end',0,0,80,10]]);
  assert.throws(()=>findItems(m,{points:true}),/ids/);
  for(const p of [null,'local',{indices:[]},{indices:[0,0]},{indices:[-1]},{indices:[1.5]},
    {indices:Array.from({length:25},(_,i)=>i)},{indices:[0],region:[0,0,1,1]},{region:[1,2,-1,1]},
    {unknown:3},{kind:'c1'},{cursor:-1},{cursor:1.2},{limit:0},{limit:25},{space:'posed'}])
    assert.throws(()=>query(m,p),/points|region/);
});
