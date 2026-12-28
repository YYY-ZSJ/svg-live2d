import test from 'node:test';
import assert from 'node:assert/strict';
import {pulseScene,pulseFixture,slotFrame,openPulse} from './test_interop_slot_fixture.mjs';
import {importSequence} from './test_interop_sequence_fixture.mjs';
import {boundaries} from './bake-grid.mjs';
import {exportMixedSpine} from './interop-asset-spine-bake.mjs';
import {neighbor32} from './interop-spine-tracks.mjs';

function times(model,out){
  const end=model.animation.duration,points=new Set();
  function add(t){
    if(t<0||t>end)return;
    points.add(Math.fround(t));
    if(t>0)points.add(neighbor32(t,-1));
    if(t<end)points.add(neighbor32(t,1));
  }
  boundaries(model,0,end,add,{slots:new Set(['sleeve','badge'])});
  for(const {attachment} of Object.values(out.slots))for(const {time} of attachment)add(time);
  for(let i=0;i<=120*end;i++)points.add(Math.fround(i/120));
  return points;
}

test('Spine 附件 · 跨层淡变、反放、空附件与任意循环入口在邻近单精度时刻回读',t=>{
  let seed=1349;
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32);
  const pick=a=>a[Math.floor(rand()*a.length)];
  const {model}=pulseScene(),[spark,,veil]=model.animation.layers;
  const cases=process.argv.includes('--extended')?1200:96;
  const stats={accepted:0,refused:0,checks:0,collision:0,reordered:0};
  for(let i=0;i<cases;i++){
    spark.start=rand()*.2;spark.end=3-rand()*.15;
    spark.rate=pick([-2,-1,-.5,.5,1,1.3,1.5,2,3.5,4]);
    spark.weight=pick([.45,.5,.8,1]);spark.offset=pick([0,.125,.33,1.125,1.5]);
    spark.fadeCurve=pick(['linear','sine']);spark.fadeIn=rand()*.4;spark.fadeOut=rand()*.3;
    veil.start=.4+rand();veil.end=veil.start+.95;
    veil.rate=pick([-.75,-1.5,.5,1,2,3]);veil.weight=pick([.45,.5,.8,1]);
    veil.loop=rand()>.35;veil.offset=pick([0,.125,.5]);veil.fadeCurve=pick(['linear','sine']);
    let out;
    try{out=exportMixedSpine(model,{animation:'take',bake:{slots:true,orders:true,snapSteps:true}});}
    catch(e){
      assert.equal(e.at,'asset.options.bake.slots');
      assert.match(e.message,/无法分离|先后/);
      stats.refused++;
      if(e.message.includes('先后'))stats.reordered++;
      else stats.collision++;
      continue;
    }
    stats.accepted++;
    const source=slotFrame(model),target=slotFrame(openPulse(out.data).model);
    for(const at of times(model,out.data.animations.take)){
      stats.checks++;
      assert.deepEqual(target(at),source(at),'第 '+i+' 组，主轴 '+at);
    }
  }
  t.diagnostic(JSON.stringify(stats));
  assert.ok(stats.accepted>cases/2&&stats.checks>cases*300);
});

function flash(deform,attachment,inverse=false,order=false){
  const {model,session}=importSequence(pulseFixture());
  const clip=model.animation.clips.find(c=>c.id==='SpineClip.loop');
  const {timePrecision,keys,...row}=clip.propertyTracks.find(r=>r.kind==='deform');
  const a=keys[0][1],b=keys[1][1];
  const offsets=inverse?[[deform,a,'inverseStep'],[1,b]]:[[0,a,'step'],[deform,b]];
  session.dispatch({op:'motion-settings',duration:1,loop:false});
  session.dispatch({op:'property-set',id:'flash',value:{...row,keys:offsets}});
  const flip=model.animation.clips.find(c=>c.id==='SpineClip.flip').propertyTracks.find(r=>r.kind==='order');
  const value=order?{...flip,timePrecision:undefined,keys:[[attachment,flip.keys[0][1]]]}:
    {kind:'slot',target:'badge',channel:'attachment',keys:[[attachment,'sky']]};
  session.dispatch({op:'property-set',id:'pin',value});
  return exportMixedSpine(model,{animation:'take',bake:{deforms:true,
    ...order?{orders:true}:{slots:['badge']},snapSteps:true,tolerance:.0001}});
}

test('Spine 附件 · 换图或绘序与网格阶跃不互相吞帧，区分同刻生效和反向保持',()=>{
  const earlier=.300000001,later=.300000003;
  for(const order of [false,true]){
    const run=(dt,at,inverse=false)=>flash(dt,at,inverse,order);
    const field='asset.options.bake.'+(order?'orders':'slots');
    for(const [dt,at,inverse,side] of [[earlier,later,false,'前'],[later,earlier,false,'时'],[later,later,true,'时']])
      assert.throws(()=>run(dt,at,inverse),e=>e.at===field&&e.message.includes('切换'+side+'的修形')&&e.hint.includes('错开'));
    for(const t of [later,.7]){
      const {report}=run(t,t);
      assert.equal(report.bake.switchChecks,2);
      assert.equal(report.bake.switchMaxError,0);
    }
  }
});
