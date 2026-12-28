import test from 'node:test';
import assert from 'node:assert/strict';
import {makeSkeleton} from './skeleton.mjs';
import {pathGuide,guideOrder} from './skeleton-path.mjs';
import {at} from './geometry.mjs';
import {documentSession} from './model.mjs';
import {modelingFixture} from './test_modeling_fixture.mjs';
import {propertiesAt} from './property-tracks.mjs';
import {createInstance,loadModel} from './web-runtime.mjs';

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' ≠ '+b);
test('S03 · 平移映射旋转与缩放，独立通道权重和空间',()=>{
  const m=modelingFixture(),s=documentSession(m);
  const rule={type:'copy',id:'convert',from:'upper',bone:'lower',space:'local',mappings:[
    {from:'x',to:'angle',input:[0,100],output:[0,180]},
    {from:'x',to:'scaleX',input:[0,100],output:[1,2],mix:.5}]};
  s.dispatch({op:'constraint.set',value:rule});
  const pose=makeSkeleton(m.rig)({},{upper:{x:100}}).world.get('lower');
  near(pose[0],-1.5);near(pose[1],0);
  assert.throws(()=>s.dispatch({op:'constraint.set',value:{...rule,mappings:[{...rule.mappings[0],input:[1,1]}]}}));
});
test('S02 · 路径变形、加权导向、按下一点伸长和自引用诊断',()=>{
  const m=modelingFixture(),s=documentSession(m);
  const c={id:'tail',type:'path',path:'seam',bones:['lower'],guide:{vertices:[[0,0],[10,0],[20,0]],weights:[{upper:1},{upper:1},{upper:1}]}};
  s.dispatch({op:'constraint.set',value:c});
  s.dispatch({op:'property-set',id:'curve',value:{kind:'path',target:'tail',channel:'offsets',keys:[[0,[[0,0],[0,0],[0,0]]],[1,[[0,10],[0,10],[0,10]]]]}});
  const result=makeSkeleton(m.rig)({},{upper:{x:35}},propertiesAt(m,.5).constraints);
  near(result.world.get('lower')[4],10);near(result.world.get('lower')[5],5);
  assert.throws(()=>s.dispatch({op:'constraint.set',value:{...c,bones:['upper']}}));
  const bones=Array.from({length:8},(_,i)=>({id:'p'+i,length:10,x:0,y:0,angle:0}));
  const follow={type:'path',id:'guide',bones:bones.map(b=>b.id),rotate:'chainScale',spacing:17};
  const snake=makeSkeleton({bones,constraints:[follow]},()=>pathGuide('M0 0 Q40 70 150 0'))({});
  for(let i=0;i<7;i++){
    const tip=at(snake.world.get('p'+i),[10,0]),next=snake.world.get('p'+(i+1));
    near(tip[0],next[4]);near(tip[1],next[5]);
  }
});
test('S02 · 路径之间按导向权重排序，报告间接循环',()=>{
  const byId=new Map(['a','b'].map(id=>[id,{id}]));
  const first={id:'first',bones:['a'],guide:{weights:[{b:1}]}},second={id:'second',bones:['b']};
  assert.deepEqual(guideOrder([first,second],byId),[second,first]);
  second.guide={weights:[{a:1}]};
  assert.throws(()=>guideOrder([first,second],byId),/first → second → first/);
});

test('S07 · 多骨加权边界跟随骨骼且可修正',()=>{
  const m=modelingFixture();
  m.rig.attachments=[{id:'arm',kind:'bounds',points:[[0,0],[1,0],[1,1]],weights:[{upper:1},{lower:1},{upper:.5,lower:.5}]}];
  const s=documentSession(m);
  s.dispatch({op:'property-set',id:'hit',value:{kind:'bounds',target:'arm',channel:'offsets',keys:[[0,[[0,0],[0,2],[0,0]]]]}});
  const a=createInstance(loadModel(m));const pts=a.attachment('arm').points;
  assert.deepEqual(pts,[[25,50],[75,52],[50.5,51]]);
});
