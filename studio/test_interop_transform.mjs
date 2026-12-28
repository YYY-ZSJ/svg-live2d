import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {blankProject} from './project-settings.mjs';
import {documentSession,sample} from './model.mjs';
import {animatedSkeleton} from './animated-skeleton.mjs';
import {propertiesAt} from './property-tracks.mjs';
import {propertyKey,keyPreviewTime} from './control-key.mjs';
import {exportFormat,prepareImport} from './interop.mjs';

const fmt='spine-4.2';
const source=JSON.parse(fs.readFileSync(new URL('./test_interop_transform.json',import.meta.url)));
function load(data,options={}){
  const model=blankProject('指针与转轴',512,512),s=documentSession(model);
  const {report,command}=prepareImport(model,fmt,data,{animation:'ease',...options});
  s.dispatch(command);return {s,model,report};
}
function world(m){
  const run=animatedSkeleton(m);
  return t=>run(sample(m,t),propertiesAt(m,t)).world;
}
function equalMotions(a,b,tolerance=1e-5,origin=[0,0]){
  const first=world(a),second=world(b);
  for(let i=0;i<=240;i++){
    const t=i/240,other=second(t);
    for(const [id,m] of first(t))m.forEach((v,j)=>{
      const error=Math.abs(v+(origin[j-4]??0)-other.get(id)[j]);
      assert.ok(error<tolerance,id+' at '+t+' / '+j+' error '+error);
    });
  }
}

test('双目标、局部整圈、相对原点、负权重和剪切键可编辑导回',()=>{
  const origin=[245,91],{model,s,report}=load(source,{origin});
  assert.equal(report.constraints,4);assert.equal(report.losses.filter(l=>l.includes('4.2.22')).length,4);
  const [aim,add,local]=model.rig.constraints;
  assert.deepEqual(aim.bones,['world','ear']);assert.equal(aim.mixes.y,-.29);
  assert.deepEqual(add.origin,origin);assert.equal(local.scaleMode,'ratio');
  equalMotions(load(source).model,model,1e-6,origin);
  assert.equal(propertiesAt(model,.55).constraints[aim.id].followShear,.7);
  s.dispatch(propertyKey(model,'constraint',aim.id,'followX',.3,-.65));
  const {data}=exportFormat(model,fmt);
  assert.equal(data.animations.ease.transform.world.find(k=>k.time===.3).mixX,-.65);
  assert.equal(data.transform[0].y,-6);
  const copy=load(JSON.parse(JSON.stringify(data)),{origin}).model;
  equalMotions(model,copy);
  s.dispatch({op:'undo'});equalMotions(load(source,{origin}).model,model);
});

test('旧读取器复现须明确选择，保留原输入，不影响新导入',()=>{
  const {model,report}=load(source,{transformShear:'first'});
  assert.equal(report.losses.filter(s=>s.includes('未写入工程')).length,4);
  const {data}=exportFormat(model,fmt);
  for(const frames of Object.values(data.animations.ease.transform))assert.ok(frames.every(f=>f.mixShearY===0));
  equalMotions(model,load(data).model);
  assert.equal(source.animations.ease.transform.world[1].mixShearY,.7);
  assert.throws(()=>load(source,{transformShear:'legacy'}),/first/);
});

test('总混合与独立轴曲线相乘，保持键和浮点时刻不互相覆盖',()=>{
  const {s,model}=load(source),{id}=model.rig.constraints[0];
  for(const [t,w] of [[0,.1],[.82,.95],[1,1]])s.dispatch(propertyKey(model,'constraint',id,'mix',t,w));
  const {data,report}=exportFormat(model,fmt);
  assert.ok(report.losses.some(s=>s.includes('逐轴采样')));
  const other=load(data).model;
  let peak=0;
  for(let i=0;i<=1000;i++){
    const t=i/1000,a=propertiesAt(model,t).constraints[id],b=propertiesAt(other,t).constraints[id];
    for(const k of ['followX','followY','followAngle','followScaleX','followScaleY','followShear'])
      peak=Math.max(peak,Math.abs(a.mix*a[k]-b[k]));
  }
  assert.ok(peak<.00011,String(peak));
});

test('控制骨不存在、空间不明或本组循环时逐项报告，仍导入可编辑的余项',()=>{
  const data=structuredClone(source);
  data.transform[0].target='absent';
  data.transform[1].bones=['root'];
  data.transform[2].local='yes';
  const {report}=load(data);
  assert.equal(report.constraints,1);
  for(const id of ['world','add','local'])assert.ok(report.losses.some(s=>s.includes('transform/'+id)));
});

test('导入的最后一帧可到达，源时钟和编辑定位区分，重打不会创建单精度重叠键',()=>{
  const src=structuredClone(source),clock=Math.fround(.55);
  src.animations={ease:{
    bones:{handle:{rotate:[{value:0,curve:'stepped'},{time:.55,value:10}]}},
    transform:{world:[{mixX:0,curve:'stepped'},{time:.55,mixX:-1}]}
  }};
  const {model,s}=load(src),row=model.animation.propertyTracks.find(r=>r.channel==='followX');
  assert.equal(model.animation.duration,clock);
  assert.equal(keyPreviewTime(model,.55),clock);
  assert.equal(keyPreviewTime(model,.4),.4);
  const read=t=>propertiesAt(model,t).constraints[row.target].followX;
  assert.equal(read(.55),0);assert.equal(read(clock),-1);
  s.dispatch({op:'property-key',id:row.id,time:clock,value:-.75});
  assert.equal(read(clock),-.75);
  const name='Spine.handle.angle';
  s.dispatch({op:'motion-key',name,time:clock,value:-6});
  assert.equal(model.animation.tracks[name].length,2);assert.equal(model.animation.tracks[name][1][0],.55);
  assert.equal(sample(model,clock)[name],-6);
  const out=exportFormat(model,fmt).data.animations.ease;
  assert.deepEqual(out.transform.world.map(f=>f.time),[0,.55]);
  assert.equal(out.bones.handle.rotate.at(-1).time,.55);
  s.dispatch({op:'property-key',id:row.id,time:clock,remove:true});
  assert.equal(read(clock),0);
});
