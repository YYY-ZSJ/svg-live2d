import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {blankProject} from './project-settings.mjs';
import {documentSession,sample} from './model.mjs';
import {exportFormat,prepareImport} from './interop.mjs';
import {propertiesAt} from './property-tracks.mjs';
import {animatedSkeleton} from './animated-skeleton.mjs';
import {modelingFixture} from './test_modeling_fixture.mjs';
import {createInstance,loadModel} from './web-runtime.mjs';

const fmt='spine-4.2';
const fixture=()=>JSON.parse(readFileSync(new URL('./test_interop_physics.json',import.meta.url)));
function load(data,animation='gust'){
  const m=blankProject('飘带',512,512),s=documentSession(m);
  const {command,report}=prepareImport(m,fmt,data,{animation});
  s.dispatch(command);return {m,s,report};
}
function run(m){
  const solve=animatedSkeleton(m);
  return time=>solve(sample(m,time),propertiesAt(m,time),{time,animation:true});
}

test('X02 · 物理曲线、复位、条件挂件和参考尺寸在两轮编辑后保持',()=>{
  const source=fixture(),{m,report}=load(source);
  assert.equal(report.constraints,3);assert.equal(report.clips,3);
  assert.equal(report.losses.length,1);assert.match(report.losses[0],/4\.2\.22/);
  const [root,ribbon,tag]=m.rig.constraints;
  assert.deepEqual([root.bone,ribbon.bone,tag.bone],['root','ribbon','tag']);
  assert.equal(root.gravity,22.5);assert.equal(ribbon.stiffness,165);assert.equal(ribbon.speedLimit,800);
  assert.equal(ribbon.angleMix,.8);assert.equal(tag.wind,-150);assert.equal(root.angleMix,0);
  assert.equal(m.animation.propertyTracks.length,11);
  const actor=createInstance(loadModel(m));
  try{
    assert.equal(Object.keys(actor.update(0).modeling.bonePhysics).length,2);
    actor.wear([m.rig.outfits[0].id]);
    assert.equal(Object.keys(actor.update(.2).modeling.bonePhysics).length,3);
  }finally{actor.dispose();}
  const out=exportFormat(m,fmt);
  assert.equal(out.report.losses.length,1);
  const data=JSON.parse(JSON.stringify(out.data));
  assert.equal(data.skeleton.referenceScale,150);
  assert.deepEqual(data.skins.find(v=>v.name==='ticket').physics,['extra']);
  assert.deepEqual(data.animations.gust.physics[''].wind[0].curve,source.animations.gust.physics[''].wind[0].curve);
  assert.deepEqual(data.animations.gust.physics[''].reset,source.animations.gust.physics[''].reset);
  assert.deepEqual(data.animations.gust.physics.extra.reset,[{time:.8}]);
  assert.equal(data.animations.shared.physics[''].strength[0].value,45);
  assert.equal(data.animations.drift.physics.slide.reset.length,1);
  for(const clip of Object.keys(source.animations)){
    const original=load(source,clip).m,a=run(original),b=run(load(data,clip).m);
    for(let i=0;i<=240;i++){
      const t=i/240*original.animation.duration,other=b(t);
      for(const [id,mat] of a(t).world)mat.forEach((v,j)=>assert.ok(Math.abs(v-other.world.get(id)[j])<1e-8));
    }
  }
});

test('X02 · 只修改一件的共享风力不覆盖同组，清除重复复位令牌',()=>{
  const {m,s}=load(fixture()),root=m.rig.constraints[0];
  const edit=(channel,keys)=>{
    const row=m.animation.propertyTracks.find(r=>r.target===root.id&&r.channel===channel);
    s.dispatch({op:'property-set',id:row.id,value:{...row,keys}});
  };
  edit('wind',[[0,120,'step'],[1.2,-60]]);
  edit('reset',[[0,0],[.5,2],[.75,2],[.9,7]]);
  const out=exportFormat(m,fmt),tracks=out.data.animations.gust.physics;
  assert.equal(tracks['']?.wind,undefined);
  assert.equal(tracks.slide.wind[0].value,.8);assert.equal(tracks.slide.wind[0].curve,'stepped');
  assert.ok(tracks['ribbon swing'].wind[0].curve);
  assert.deepEqual(tracks.slide.reset,[{time:.5},{time:.9}]);
  assert.ok(out.report.losses.some(s=>s.includes('全局轨')));
  s.dispatch({op:'undo'});s.dispatch({op:'undo'});
  assert.ok(exportFormat(m,fmt).data.animations.gust.physics[''].wind);
});

test('X02 · 无效通道仅隔离单条，旧频率约束近似导出有提示',()=>{
  const source=fixture();
  Object.assign(source.animations.gust.physics.slide,{mass:[{value:0}],bad:[{}],damping:[{value:2}]});
  source.physics.push({name:'orphan',bone:'no'});
  const {m,report}=load(source);
  assert.equal(report.constraints,3);
  for(const s of ['mass','bad','damping','orphan'])assert.ok(report.losses.some(l=>l.includes(s)));
  assert.equal(m.animation.propertyTracks.length,9);
  const arm=modelingFixture();
  arm.rig.constraints=[{id:'tail',type:'physics',bone:'lower',frequency:2,wind:120,forceX:30,scaleYMix:.2}];
  arm.animation={duration:1,tracks:{},loop:false};
  const s=documentSession(arm);
  s.dispatch({op:'property-set',id:'drag',value:{kind:'constraint',target:'tail',channel:'frequency',keys:[[0,2],[1,4]]}});
  s.dispatch({op:'property-set',id:'wind',value:{kind:'constraint',target:'tail',channel:'wind',keys:[[0,120],[1,240]]}});
  s.dispatch({op:'property-set',id:'gust',value:{kind:'constraint',target:'tail',channel:'forceX',keys:[[0,30,'step'],[.5,-20]]}});
  const out=exportFormat(arm,fmt);
  const {wind,strength}=out.data.animations.animation.physics.tail;
  assert.equal(wind[0].value,1.5);assert.equal(wind.at(-1).value,2.2);
  assert.equal(wind.find(f=>f.time===.5).value,1.6);
  assert.equal(wind[1].curve,'stepped');
  for(let i=1;i<strength.length;i++){
    const a=strength[i-1],b=strength[i],t=(a.time+b.time)/2;
    assert.ok(Math.abs((a.value+b.value)/2-(2*Math.PI*(2+2*t))**2)<.01);
  }
  assert.equal(out.data.physics[0].wind,1.5);
  assert.equal(out.data.physics[0].strength,(4*Math.PI)**2);
  assert.equal(out.data.animations.animation.physics.tail.strength.at(-1).value,(8*Math.PI)**2);
  assert.ok(out.report.losses.some(l=>l.includes('近似')));
  assert.ok(out.report.losses.some(l=>l.includes('纵向伸缩')));
});
