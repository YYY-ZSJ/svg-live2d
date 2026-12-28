import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {findItems} from './ai-query.mjs';
import {aiGuide} from './ai-guide.mjs';
import {prepareEdit} from './ai-task.mjs';
import {readSource} from './face-plan.mjs';
import {documentSession} from './model.mjs';
import {blankProject} from './project-settings.mjs';
import {outlineTopology} from './outline-forms.mjs';
import {pathSegments} from './path-data.mjs';

const query=(m,points,id='ink')=>findItems(m,{ids:[id],points}).items[0];
const d='M0 0 C10 0 10 0 20 10 S30 20 40 10 Q43 50 43 20 T53 20 Z';

function drawing(){
  const m=blankProject('轮廓倒查',180,180);
  m.source.svg.push(['g',{id:'part',transform:'translate(90 12) scale(-2 3)'},['path',{id:'ink',d}]]);
  const base={target:'ink',topology:outlineTopology(pathSegments(d))};
  const axes=['rise','fall','turn','tip'].map(parameter=>{
    m.rig.parameters[parameter]={min:0,max:1,default:0};
    m.pose[parameter]=0;
    return {parameter,keys:[0,1]};
  });
  m.rig.outlines=[
    {...base,id:'upper',axes:[axes[0]],refs:[[2,'c1'],[1,'c1'],[1,'end'],[4,'q']],
      keys:[{at:[1],value:{offsets:[[3,1],[1,-2],[0,0],[5,6]]},locked:true}]},
    {...base,id:'corners',axes,refs:[[1,'c1']],keys:Array.from({length:16},(_,i)=>({
      at:axes.map((_,j)=>i>>j&1),value:{offsets:[[i,0]]},generated:true
    }))},
    {...base,id:'empty',axes:[axes[3]],refs:[[3,'q']],keys:[]}
  ];
  return documentSession(m).model;
}

test('原画框区分重合柄，倒查不改默认查询，筛轴仍按叠加后的实际姿态回读',()=>{
  const m=drawing(),original=structuredClone(m),region=[69,11,2,2],space='svg';
  const before=query(m,{region,space});
  assert.deepEqual(before,query(m,{region,space,outlines:false}));
  assert.deepEqual(before.points,[[1,1,'c1',70,12],[2,1,'c2',70,12]]);
  assert.ok(!('outlines' in before||'sourceCount' in before));
  const r=query(m,{region,space,outlines:true});
  assert.equal(r.pointCount,1);
  assert.equal(r.sourceCount,2);
  assert.equal(r.nextOutline,4);
  assert.deepEqual(r.outlines[0],{id:'upper',axes:['rise'],bound:4,hits:1,indices:[1],
    keys:[{at:[1],offsets:[[1,-2]],locked:true}]});
  assert.deepEqual(r.outlines[1].keys.at(-1),{at:[0,1,0,0],offsets:[[2,0]],generated:true});
  const pose={rise:1,fall:1};
  const posed=query(m,{region,space,pose,outlines:{parameter:'fall',limit:1}});
  assert.deepEqual(posed.points,[[1,1,'c1',62,6]]);
  assert.equal(posed.outlines.length,1);
  assert.deepEqual(posed.outlines[0].axes,['rise','fall','turn','tip']);
  posed.outlines[0].keys[0].offsets[0][0]=999;
  posed.outlines[0].keys[0].at[0]=999;
  assert.deepEqual(m,original);
});

test('点页和格点页互相独立，跨多个绑定取满，保留零位移、空格表和隐式 S / T',()=>{
  const m=drawing(),p={space:'local',indices:[3,1,6,10,9,99],limit:2};
  const first=query(m,{...p,outlines:true});
  assert.deepEqual(first.missingPoints,[99]);
  assert.equal(first.pointCount,5);
  assert.equal(first.nextPoint,2);
  assert.deepEqual(first.outlines[0].indices,[3,1]);
  assert.deepEqual(first.outlines[0].keys[0].offsets,[[0,0],[1,-2]]);
  assert.equal(first.outlines[0].hits,4);
  const all=[];
  for(let cursor=0;cursor!==undefined;){
    const page=query(m,{...p,outlines:{cursor,limit:3}});
    assert.deepEqual(page.points,first.points);
    for(const row of page.outlines)all.push(...row.keys.map(k=>k.offsets[0][0]));
    cursor=page.nextOutline;
  }
  assert.deepEqual(all,[0,...Array.from({length:16},(_,i)=>i)]);
  const second=query(m,{...p,cursor:2,outlines:{limit:1}});
  assert.deepEqual(second.points,[[6,3,'q',43,50],[10,4,'q',43,-10]]);
  assert.equal(second.nextOutline,1);
  assert.deepEqual(second.outlines[0].indices,[10]);
  const empty=query(m,{...p,cursor:2,outlines:{cursor:1}});
  assert.deepEqual(empty.outlines,[{id:'empty',axes:['tip'],bound:1,hits:1,indices:[6],keys:[]}]);
  assert.equal(empty.nextOutline,undefined);
  const last=query(m,{...p,cursor:4,outlines:true});
  assert.deepEqual(last.points,[[9,2,'c1',30,20]]);
  assert.deepEqual(last.outlines[0].keys[0].offsets,[[3,1]]);
  assert.equal(last.nextPoint,undefined);
});

test('不返回未选格点，空框与原有点页一致，越界输入明确报错',async()=>{
  const m=drawing();
  for(const options of [{region:[3,1,2,2]},{indices:[2]},{cursor:99},{kind:'point',indices:[1]}]){
    const r=query(m,{...options,outlines:true});
    assert.deepEqual(r.points,[]);
    assert.deepEqual(r.outlines,[]);
    assert.equal(r.nextOutline,undefined);
  }
  for(const outlines of [null,[],1,{parameter:'lost'},{parameter:null},{cursor:-1},{limit:0},{limit:13},{from:1}])
    assert.throws(()=>query(m,{outlines}),/points.outlines/);
  assert.throws(()=>query(m,{outlines:true,regions:[[0,0,2,2]]}),/points.outlines/);
  const help=await aiGuide('find','outlines');
  assert.match(help.outlines,/nextOutline/);
  assert.deepEqual(await aiGuide('--find','查轮廓绑定'),{total:1,topic:'find',...help});
});

test('玉饰改名、换起点、缩放后按新段号倒查，原始键和画布姿态分离，重开撤销可逆',()=>{
  const leaf=(suffix='',reimport=false)=>readSource(fileURLToPath(new URL('examples/ai-leaf'+suffix+'.svg',import.meta.url)),{reimport});
  const s=documentSession(leaf());
  const points={region:[51,26,2,2],kind:'handle',counts:[1],by:[0,-8],key:{parameter:'rise',at:1,create:true}};
  s.dispatch(prepareEdit(s,{paint:[{id:'leaf',points}]}).command);
  const spec={region:points.region,space:'svg',pose:{rise:.5},outlines:true};
  const a=query(s.model,spec,'leaf');
  assert.deepEqual(a.points,[[1,1,'c1',52,23]]);
  assert.deepEqual(a.outlines[0].keys,[{at:[1],offsets:[[0,-8]]}]);
  s.dispatch(prepareEdit(s,{reimport:{from:leaf('-shift',true),map:'jade=leaf'}}).command);
  const back=documentSession(JSON.parse(JSON.stringify(s.model)));
  const b=query(back.model,spec,'leaf');
  assert.deepEqual(b.points,[[4,2,'c1',52,23]]);
  assert.deepEqual(b.outlines[0].keys,[{at:[1],offsets:[[0,-16]]}]);
  back.dispatch({op:'undo'});assert.deepEqual(query(back.model,spec,'leaf'),a);
  back.dispatch({op:'redo'});assert.deepEqual(query(back.model,spec,'leaf'),b);
});
