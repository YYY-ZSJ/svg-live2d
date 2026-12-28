import test from 'node:test';
import assert from 'node:assert/strict';
import {documentSession} from './model.mjs';
import {modelingFixture} from './test_modeling_fixture.mjs';
import {prepareEdit} from './ai-task.mjs';
import {sampleTrack,handles} from './value-curve.mjs';

const start=()=>documentSession(modelingFixture());
const get=(plan,id)=>plan.draft.model.animation.propertyTracks.find(r=>r.id===id).keys;
const simple=[[0,0],[3,2],[8,4],[12,10],[15,10],[19,-3],[20,-9],[30,3]];

test('以帧号共享表格、先引用后给值、负增益错相，重开后仍是可手调的普通骨轨',()=>{
  const s=start(),before=structuredClone(s.model.animation);
  const keys={fps:30,curve:'pchip',bones:{
    lower:{dx:{copy:'upper',gain:-1,offset:3,delay:2,lockStart:true,drop:[10],set:[[5,6],[32,8,'step']]},
      dAngle:{copy:'upper',gain:-1,lockEnds:true,delay:1}},
    upper:{times:[0,15,30],dx:simple,dAngle:[0,12,0]}}};
  const original=structuredClone(keys),plan=prepareEdit(s,{keys});
  assert.deepEqual(keys,original);
  const times=new Set(plan.draft.model.animation.propertyTracks.flatMap(r=>r.keys.map(k=>k[0])));
  assert.deepEqual([...times].sort((a,b)=>a-b),[0,3/30,5/30,8/30,12/30,14/30,.5,16/30,17/30,19/30,20/30,21/30,22/30,1,32/30]);
  assert.deepEqual(plan.times,[0,5/30,12/30,.5,17/30,20/30,22/30,32/30]);
  const dx=get(plan,'lower.x');
  assert.deepEqual(dx.map(([t,v])=>[Math.round(t*30),v]),[[0,52],[5,55],[14,42],[17,42],[21,55],[22,61],[32,57]]);
  assert.equal(dx.at(-1)[2],'step');
  assert.deepEqual(get(plan,'lower.angle'),[[0,0,'smooth'],[16/30,-12,'smooth'],[1,0]]);
  s.dispatch(plan.command);
  const reopened=documentSession(JSON.parse(JSON.stringify(s.model)));
  const patched=prepareEdit(reopened,{keys:{snap:0,fps:30,bones:{lower:{dx:[[5,2]]}}}});
  assert.deepEqual(get(patched,'lower.x')[1].slice(1),[51,...dx[1].slice(2)]);
  reopened.dispatch({op:'undo'});assert.deepEqual(reopened.model.animation,before);
  reopened.dispatch({op:'redo'});assert.deepEqual(reopened.model.animation,plan.draft.model.animation);
});

test('单调内点保持速度、非等距转折与起停零速，逐段密采不越界',()=>{
  const plan=prepareEdit(start(),{keys:{fps:'30000/1001',curve:'pchip',bones:{upper:{dAngle:simple}}}});
  const keys=get(plan,'upper.angle'),rates=[];
  const fps=30000/1001;
  for(let i=0;i<keys.length-1;i++){
    const [t,v,curve]=keys[i],[end,w]=keys[i+1],rate=(w-v)/(end-t);
    const [x1,y1,x2,y2]=handles(curve);
    rates.push([rate*y1/x1,rate*(1-y2)/(1-x2)]);
    assert.equal(t,simple[i][0]/fps);
    for(let j=0;j<257;j++){
      const sample=sampleTrack(keys,t+(end-t)*j/257,'linear');
      assert.ok(sample>=Math.min(v,w)-1e-10&&sample<=Math.max(v,w)+1e-10);
    }
  }
  assert.equal(rates[0][0],0);
  assert.equal(rates.at(-1)[1],0);
  for(let i=1;i<rates.length;i++)assert.ok(Math.abs(rates[i][0]-rates[i-1][1])<1e-10);
  for(const i of [3,4,6])assert.equal(Math.abs(rates[i][0]),0);
  const expected=fps*24/(13/(2/3)+11/(2/5));
  assert.ok(Math.abs(rates[1][0]-expected)<1e-10);
});

test('帧率对属性、参数及骨骼通用。帧号邻近旧微秒键须显式对齐，也能新增其他帧',()=>{
  const s=start(),id='spin',value={kind:'bone',target:'upper',channel:'angle',keys:[[.033333,1,'step'],[1.266667,2]]};
  s.dispatch({op:'property-set',id,value});
  const keys={fps:30,bones:{upper:{angle:[[1,10],[20,14],[38,19]]}}};
  assert.throws(()=>prepareEdit(s,{keys}),e=>e.at==='keys.bones.upper.angle[0]'&&/紧邻/.test(e.message));
  assert.throws(()=>prepareEdit(s,{keys:{...keys,snap:.000001}}),e=>e.at==='keys.bones.upper.angle[1]');
  const plan=prepareEdit(s,{keys:{...keys,snap:'frame',params:{turn:[[15,3]]}}});
  assert.equal(plan.result.keys.snapped.moved,2);
  assert.deepEqual(get(plan,id),[[.033333,10,'step'],[20/30,14],[1.266667,19]]);
  assert.deepEqual(plan.times,[.033333,.5,20/30,1.266667]);
  const viaProps=prepareEdit(s,{keys:{fps:30,snap:'frame',props:{spin:[[1,8]]}}});
  assert.deepEqual(get(viaProps,id),[[.033333,8,'step'],[1.266667,2]]);
  assert.throws(()=>prepareEdit(s,{keys:{fps:30,curve:'pchip',props:{spin:[[1,8]]},params:{turn:[[0,0],[90,2]]}}}),/跨过/);
});

test('两骨各用一张时间表，手写曲线、逐骨曲线与参数复制的例外键各自生效',()=>{
  const plan=prepareEdit(start(),{timeline:{reset:true,duration:3},
    keys:{fps:30,curve:'pchip',times:[0,15,30],columns:{turn:[1,2,4]},
      params:{bend:{copy:'turn',gain:2,offset:1,drop:[15],set:[[30,7]]}},
      bones:{upper:{curve:'linear',times:[0,3,8],dy:[0,1,2],dx:[[0,0,'step'],[3,1],[8,2]]},
        lower:{times:[0,1,5],dy:{copy:'upper'},dx:[0,2,5]}}}});
  assert.deepEqual(get(plan,'upper.x'),[[0,25,'step'],[.1,26,'linear'],[8/30,27]]);
  assert.deepEqual(get(plan,'lower.y'),[[0,0,'linear'],[.1,1,'linear'],[8/30,2]]);
  assert.ok(Array.isArray(get(plan,'lower.x')[0][2]));
  assert.deepEqual(plan.draft.model.animation.tracks.bend,[[0,3,'smooth'],[1,7]]);
});

test('不接受隐性复制链、重复删改、无用时钟和不完整的自动曲线，保持原稿',()=>{
  const s=start(),before=structuredClone(s.model);
  const source={upper:{dx:simple}};
  for(const patch of [{copy:'upper',drop:[4]},{copy:'upper',drop:[8,8]},{copy:'upper',set:[[8,2]],drop:[8]},
    {copy:'upper',offset:'3'},{copy:'upper',delay:.5},{copy:'upper',lockStart:1},{copy:'lower'},{copy:'upper',drop:simple.map(k=>k[0])}])
    assert.throws(()=>prepareEdit(s,{keys:{fps:30,bones:{...source,lower:{dx:patch}}}}));
  for(const patch of [{fps:[3]},{fps:'2/0'},{snap:'frame'},{curve:'auto'},{fps:30,from:{tracks:{}}},{times:[1,2]}])
    assert.throws(()=>prepareEdit(s,{keys:{bones:source,...patch}}));
  for(const upper of [{times:[0,30],dx:simple},{times:[4,2],dx:[0,1]},{curve:'test',dx:simple},
    {dx:[[0,2],[2,3],[1,4]]},{dx:[[0,0],[2,0],[2,3]]},{dx:[[0,1],[1,'a']]}])
    assert.throws(()=>prepareEdit(s,{keys:{fps:30,curve:'pchip',bones:{upper}}}));
  assert.deepEqual(s.model,before);
});

test('原地停留的眼神后来只改远端键，首段仍保留最初的线性时序',()=>{
  const s=start();
  const hold={fps:30,curve:'pchip',bones:{upper:{dy:[[18,7],[40,7],[44,3]]}}};
  s.dispatch(prepareEdit(s,{keys:hold}).command);
  const reopened=documentSession(JSON.parse(JSON.stringify(s.model)));
  const plan=prepareEdit(reopened,{keys:{fps:30,bones:{upper:{dy:[[40,8]]}}}});
  const keys=get(plan,'upper.y');
  assert.deepEqual(keys[0],[.6,57]);
  assert.ok(Math.abs(sampleTrack(keys,(18+.25*22)/30,'linear')-57.25)<1e-12);
});
