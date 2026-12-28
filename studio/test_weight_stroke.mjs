import test from 'node:test';
import assert from 'node:assert/strict';
import {brushHits,weightFootprint} from './weight-footprint.mjs';
import {brushCommands} from './weight-stroke.mjs';
import {elbowFixture} from './test_elbow_fixture.mjs';
import {documentSession} from './model.mjs';

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,a+' ≠ '+b);

test('A06 · 柔边覆盖比例和稀疏、密集笔压沿线一致',()=>{
  const vertices=[[0,0],[5,5],[6,7.5],[10,0],[5,10]],radius=10;
  for(const count of [1,2,3,10,200]){
    const area=weightFootprint(vertices,{radius,feather:.5}),path=[],pressures=[];
    for(let i=0;i<=count;i++){
      const p=[10*i/count,0],w=.2+.6*i/count;
      area.add(p,w);path.push(p);pressures.push(w);
    }
    const hits=area.hits();
    assert.deepEqual(hits,brushHits(vertices,path,radius,'linear',{feather:.5,pressures}));
    assert.deepEqual(hits.map(v=>v[0]),[0,1,2,3]);
    for(const [i,w] of hits)near(w,[.2,.5,.28,.8][i]);
    area.add([10,0],.91);near(area.hits().at(-1)[1],.91);
  }
  assert.deepEqual(brushHits(vertices,[[5,0]],radius,'linear',{feather:0}).map(v=>v[1]),[1,1,1,1]);
});

test('A06 · 斜向原路重描保持较强压力，分段和倒向不改结果',()=>{
  const vertices=[[14,-26/3],[42,26/3],[28.5,3],[5,-18],[52,24]];
  const a=[5,-18],b=[52,24],mid=[28.5,3];
  const draw=(path,pressures)=>brushHits(vertices,path,12,'linear',{pressures});
  const first=draw([a,b],[1,.4]);
  assert.deepEqual(draw([b,a],[.4,1]),first);
  assert.deepEqual(draw([a,b,a],[1,.4,.1]),first);
  for(const pressures of [[1,.4,.25,.1],[.1,.4,.7,1]]){
    const back=new Map(draw([a,b,mid,a],pressures));
    for(const [i,w] of first)near(back.get(i),w);
  }
  const start=[1e6,1e6+10],end=[1e6+14,1e6+23],third=start.map((x,i)=>x+(end[i]-x)/3);
  const retraced=brushHits([third],[start,end,third,start],12,'linear',{pressures:[1,.4,.2,.1]});
  near(retraced[0][1],.8);
});

test('A06 · 笔压只在等距时取大，近邻、端点和半径边界按实际距离判定',()=>{
  for(const scale of [1e-6,1,1e6]){
    const vertices=[[0,0],[0,1e-10],[-5,0],[0,3]].map(([x,y])=>[(1e9+x)*scale,y*scale]);
    const area=weightFootprint(vertices,{radius:2*scale,falloff:'constant'});
    for(const [x,y,p] of [[-4,-1,.9],[4,-1,.9],[4,1,.2],[-4,1,.2]])area.add([(1e9+x)*scale,y*scale],p);
    assert.deepEqual(area.hits(),[[0,.9],[1,.2],[2,.9]]);
  }
});

test('A06 · 三片袖子的锁、压力、陈旧笔迹与异常回滚',()=>{
  const m=elbowFixture(),session=documentSession(m);
  const cmd={op:'skin.brush',id:'woven',bone:'lower',radius:4,weight:.8,feather:.5,
    pressures:[.25,.75],path:[[-3,0],[104,0]],expectRevision:m.revision};
  const before=structuredClone(m.rig.skins),ids=['lining','trim'];
  session.dispatch(brushCommands(m,cmd,ids));
  for(const skin of m.rig.skins.filter(s=>s.mesh)){
    const old=before.find(s=>s.id===skin.id);
    assert.deepEqual(skin.vertexWeights[22],old.vertexWeights[22]);
    const start=old.vertexWeights[27].lower;
    near(skin.vertexWeights[27].lower,start+(.8-start)*.5);
    for(const v of skin.vertexWeights)near(Object.values(v).reduce((a,b)=>a+b),1);
  }
  const after=structuredClone(m.rig.skins);
  assert.throws(()=>session.dispatch(brushCommands(m,cmd,ids)));
  assert.deepEqual(m.rig.skins,after);
  session.dispatch({op:'undo'});assert.deepEqual(m.rig.skins,before);
  for(const edit of [{feather:1.4},{feather:null},{pressures:[.1]},{pressures:[1,1.2]},{pressures:[.5,null]}]){
    const bad={...cmd,...edit,expectRevision:m.revision};
    assert.throws(()=>session.dispatch(bad),/笔压|柔边/);
    assert.throws(()=>session.dispatch(brushCommands(m,bad,ids)),/笔压|柔边/);
    assert.deepEqual(m.rig.skins,before);
  }
});
