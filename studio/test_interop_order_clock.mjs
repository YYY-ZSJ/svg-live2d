import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {orderScene,openSleeve,sampleOrder} from './test_interop_order_fixture.mjs';
import {blankProject} from './project-settings.mjs';
import {documentSession} from './model.mjs';
import {prepareImport,exportFormat} from './interop.mjs';
import {boundaries} from './bake-grid.mjs';
import {exportMixedSpine} from './interop-asset-spine-bake.mjs';
import {neighbor32} from './interop-spine-tracks.mjs';

test('Spine 绘序 · 只含几何附件的直轨保留首尾、原姿态和单精度时钟，无资产损失',()=>{
  const model=blankProject('命中和裁剪',180,150);
  const data=JSON.parse(readFileSync(new URL('./test_interop_bounds.json',import.meta.url)));
  const {command}=prepareImport(model,'spine-4.2',data,{origin:[47,86]});
  documentSession(model).dispatch(command);
  const {data:out,report}=exportMixedSpine(model,{animation:'take',bake:{orders:true}});
  assert.deepEqual(report.losses,[]);
  const drawn=out.animations.take.drawOrder;
  assert.deepEqual(drawn.map(k=>k.time),[0,.25,Math.fround(.85),1]);
  assert.deepEqual(drawn[2],{time:Math.fround(.85)});
  assert.deepEqual(out.animations.take.attachments,out.animations.guard.attachments);
});

test('Spine 绘序 · 固定裁剪范围变化时直导报告、显式烘焙拒写，仅内部换序放行',()=>{
  const {model,session}=orderScene({deform:false});
  const {order,...fixed}=model.rig.attachments.find(a=>a.kind==='clip');
  session.dispatch({op:'attachment.set',value:fixed});
  const direct=exportFormat(model,'spine-4.2');
  assert.ok(direct.report.losses.some(s=>s.includes('固定裁剪')&&s.includes('sweep')));
  assert.ok(direct.data.animations.sweep.drawOrder.length);
  const run=()=>exportMixedSpine(model,{animation:'take',bake:{orders:true}});
  assert.throws(run,e=>e.at==='asset.options.bake.orders'&&e.message.includes(fixed.id)&&
    e.message.includes('0.125 秒')&&e.hint.includes(order));
  const [cut,blue,gold,tab,end,gem]=model.rig.orders[0].targets;
  session.dispatch({op:'batch',commands:[
    {op:'motion-layer',id:'sweep',enabled:false},
    {op:'property-set',id:order,value:{kind:'order',target:order,channel:'sequence',
      keys:[[.25,[cut,tab,blue,gold,end,gem]],[.75,null]]}}
  ]});
  const {data,report}=run();
  assert.ok(!report.losses.some(s=>s.startsWith('take ')));
  assert.equal(data.animations.take.drawOrder[1].offsets.length,2);
});

function samples(model,data){
  const times=new Set();
  function add(t){
    if(t<0||t>2)return;
    times.add(Math.fround(t));
    if(t>0)times.add(neighbor32(t,-1));
    if(t<2)times.add(neighbor32(t,1));
  }
  boundaries(model,0,2,add,{orders:new Set([model.rig.orders[0].id])});
  for(const {time} of data.animations.take.drawOrder)add(time);
  for(let k=0;k<=240;k++)times.add(Math.fround(k/120));
  return times;
}

test('Spine 绘序 · 160 组合成播放时钟，区分可表示的切换与仅在反向循环接缝出现的中间态',t=>{
  let seed=1234567;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32);
  const pick=options=>options[Math.floor(random()*options.length)];
  const {model}=orderScene({reverse:true,shading:true,deform:false});
  const [sweep,shade]=model.animation.layers;
  let checks=0,refused=0;
  for(let i=0;i<160;i++){
    sweep.rate=pick([-2,-1.25,-1,-.5,.75,1,1.5,2,2.5,3.5,4]);
    sweep.loop=random()>.15;
    sweep.fadeIn=random()*.35;sweep.fadeOut=random()*.35;
    sweep.fadeCurve=random()>.5?'sine':'linear';sweep.weight=pick([.49,.5,.57,1]);
    sweep.offset=pick([0,.125,.33,.5,1]);sweep.start=random()*.15;sweep.end=random()*.25+1.75;
    shade.weight=pick([.48,.5,.71,1]);shade.rate=pick([-1.25,1,-2,3]);
    shade.offset=pick([.1,.3,.5]);shade.fadeCurve=sweep.fadeCurve;
    shade.loop=true;shade.start=.5+random()*.2;shade.end=1.6;
    let result;
    try{result=exportMixedSpine(model,{animation:'take',bake:{orders:true,snapSteps:true}});}
    catch(error){
      assert.match(error.message,/无法分离.*绘序切换/);
      assert.ok(sweep.rate<0&&sweep.loop||shade.rate<0);
      refused++;continue;
    }
    const before=sampleOrder(model),after=sampleOrder(openSleeve(result.data).model);
    for(const time of samples(model,result.data)){
      checks++;
      assert.deepEqual(after(time),before(time),'第 '+i+' 组，主轴 '+time);
    }
  }
  assert.ok(checks>25000&&refused>0);
  t.diagnostic(JSON.stringify({checks,refused}));
});
