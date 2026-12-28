import test from 'node:test';
import assert from 'node:assert/strict';
import {documentSession} from './model.mjs';
import {clipOrder} from './test_clip_scene.mjs';
import {orderChoice,orderedClip} from './drawing-order.mjs';
import {orderLayers} from './batch-pose.mjs';
import {partPasses} from './batch-part-passes.mjs';

function drawGroups(actors,capacity=32){
  const groups=[];
  const passes=partPasses({
    open(clips){if(clips)groups.push([]);},
    draw(i){groups.at(-1).push(i);},
    close(rule,rows){for(const row of rows)assert.equal(row.rule.stencil?.page,rule.stencil?.page);}
  },capacity);
  for(const [i,r] of actors.entries()){
    passes.open([r.x,0,r.x+(r.w??1),1]);
    passes.open();
    passes.draw(i);
    passes.close({mode:r.mode,alphaMode:r.alphaMode,stencil:{page:r.page},attachment:{inverse:!!(i%2)}},1);
    passes.close({mode:'normal'},1);
  }
  passes.flush();
  return groups;
}

test('不同遮罩页可以隔着不相交的实例归组，绘序相交处形成边界',()=>{
  const actors=Array.from({length:8},(_,x)=>({x,page:x%2}));
  assert.deepEqual(drawGroups(actors),[[0,2,4,6],[1,3,5,7]]);
  assert.deepEqual(drawGroups(actors,3),[[0,2,4],[1,3,5],[6],[7]]);
  actors[2].x=1;
  assert.deepEqual(drawGroups(actors),[[0],[1,3,5,7],[2,4,6]]);
  actors[2].w=3;
  const groups=drawGroups(actors);
  assert.deepEqual(groups,[[0],[1],[2,4,6],[3,5,7]]);
});

test('分开混色和透明度算法，复用等价规则的着色器',()=>{
  const actors=[{},{mode:'multiply'},{mode:'normal'},{alphaMode:'conjoint'},
    {mode:'multiply',alphaMode:'over'},{alphaMode:'over'}].map((r,x)=>({...r,x}));
  assert.deepEqual(drawGroups(actors),[[0,2,5],[1,4],[3]]);
});

test('窗口交错和反复换页时，所有有像素重叠的角色均保持原序',()=>{
  let state=37;
  const int=n=>(state=state*48271%2147483647)%n;
  for(let k=0;k<250;k++){
    const actors=Array.from({length:50},()=>({x:int(53),w:1+int(9),page:int(4)}));
    const groups=drawGroups(actors,4),position=new Map();
    groups.forEach((group,i)=>{
      assert.ok(group.length<=4);
      for(const id of group)position.set(id,i);
    });
    assert.equal(position.size,actors.length);
    for(const [i,a] of actors.entries())for(let j=0;j<i;j++){
      const b=actors[j];
      if(a.x<b.x+b.w&&b.x<a.x+a.w)assert.ok(position.get(j)<position.get(i));
    }
  }
});

test('转身重排外层时，内层已保持的眼睑绘序不能被改回初始值',()=>{
  const source=['eye','lid','fringe','pin','cape'];
  for(const invert of [false,true]){
    const layers=source.map((id,i)=>({id,groups:i<3?['head',id]:[id]}));
    const make=(parameter,targets)=>orderLayers({targets,id:parameter,parameter,range:[1,1]},layers);
    const orders=[make('turn',['cape','pin','head']),make('blink',['lid','eye'])];
    if(invert)orders.reverse();
    for(const [turn,blink] of [[0,1],[1,1],[0,1],[1,0],[1,1],[0,0]]){
      for(const apply of orders)apply({turn,blink});
      const head=blink?['lid','eye','fringe']:['eye','lid','fringe'];
      assert.deepEqual(layers.map(l=>l.id),turn?['cape','pin',...head]:[...head,'pin','cape']);
    }
  }
});

test('多段绘序和跨槽遮罩共用同一切换点，时间轴优先，改名和撤销均可还原',()=>{
  const m=clipOrder(),r=m.rig.orders[0],source=r.targets;
  m.rig.parameters.turn={min:0,max:360,repeat:true,default:0};m.pose.turn=0;
  const near=['center','gate','right','left'],far=['right','center','gate','left'];
  const value={...r,parameter:'turn',stops:[{at:45,targets:near},{at:135,targets:far},{at:315,targets:source}]};
  const s=documentSession(m),set=v=>s.dispatch({op:'order.set',value:v});
  set(value);
  const rule=m.rig.orders[0],mask=m.rig.attachments[1],clip=orderedClip(m.rig,mask,m.source.svg);
  const choices=Object.fromEntries(source.map(id=>[id,'on']));
  for(const [turn,expected] of [[0,source],[44.99,source],[45,near],[134,near],[135,far],[220,far],[315,source],[360,source]]){
    assert.deepEqual(orderChoice(rule,{turn},undefined,[]).requested,expected);
    assert.deepEqual(clip(choices,{turn},{}),expected.slice(expected.indexOf('gate')));
    assert.deepEqual(clip(choices,{turn},{lift:near}),near.slice(1));
    assert.deepEqual(clip(choices,{turn},{lift:null}),source.slice(1));
  }
  s.dispatch({op:'param.rename',map:{turn:'方位'}});
  assert.equal(m.rig.orders[0].parameter,'方位');
  s.dispatch({op:'undo'});
  assert.deepEqual(m.rig.orders[0],value);
  for(const stops of [[],[{at:0,targets:source.slice(1)}],[{at:0,targets:['left',...source.slice(0,3)]}],
    [{at:361,targets:far}],value.stops.toReversed(),[value.stops[0],value.stops[0]]]){
    assert.throws(()=>set({...value,stops}),/绘序/);
    assert.deepEqual(m.rig.orders[0],value);
  }
  assert.throws(()=>set({...value,range:[0,1]}),/绘序/);
  s.dispatch({op:'undo'});
  assert.deepEqual(m.rig.orders[0],r);
});

test('空余步骤透明补齐，保留有多重采样的直接绘制和嵌套、特殊混色隔离',()=>{
  const events=[],passes=partPasses({
    open(clips){if(clips)events.push(['start',clips.length]);},
    draw(id){events.push(id);},
    close(rule,steps){if(!rule.actor)events.push(steps.map(s=>[s.rule.stencil?.page??null,s.alpha]));}
  },32);
  const plain={mode:'normal'},stencil={stencil:{page:2}};
  function record(x,rules,outer){
    passes.open([x,0,x+1,1]);passes.draw(x);
    if(outer)passes.open();
    for(const r of rules){
      passes.open();passes.draw('mask'+x);passes.close(r,.75);passes.draw('next'+x);
    }
    if(outer)passes.close(plain,.25);
    passes.close({actor:true},1);
  }
  record(0,[stencil]);record(1,[plain,stencil]);record(2,[plain]);record(3,[]);
  record(4,[{mode:'multiply'}]);record(5,[stencil],true);record(6,[{stencil:{page:3}}]);
  passes.flush();
  assert.deepEqual(events.slice(0,11),[['start',2],0,1,'mask0','mask1',[[2,.75],[null,.75]],'next0','next1',
    'mask1',[[null,0],[2,.75]],'next1']);
  assert.deepEqual(events.filter(e=>e[0]==='start').map(e=>e[1]),[2,1,1,1,1]);
  assert.deepEqual(events.filter(e=>Number.isInteger(e)),[0,1,2,3,4,5,6]);
});

test('相邻窗口共用图集页时只取各自队首，不能越过遮挡或跳过中间页',()=>{
  const orders=[[0,1,0,1,0],[1,0,1,0],[0,0,1,1,0],[],[1,2,1],[1,2,1]];
  const draws=[];
  const passes=partPasses({draw:(actor,{page},order)=>draws.push({actor,page,order})},32,true);
  for(const [i,sequence] of orders.entries()){
    const x=i===5?4:i;
    passes.open([x,0,x+1,1]);
    sequence.forEach((page,order)=>passes.draw(i,{page},order));
    passes.close({mode:'normal',actor:true},1);
  }
  passes.flush();
  for(const [i,sequence] of orders.entries()){
    assert.deepEqual(draws.filter(d=>d.actor===i).map(d=>d.order),sequence.map((_,k)=>k));
  }
  assert.deepEqual(draws.filter(d=>d.actor>=4).map(d=>d.actor),[4,4,4,5,5,5]);
  const first=draws.filter(d=>d.actor<3);
  assert.deepEqual(first.filter((d,j)=>d.page!==first[j-1]?.page).map(d=>d.page),[0,1,0,1,0]);
});
