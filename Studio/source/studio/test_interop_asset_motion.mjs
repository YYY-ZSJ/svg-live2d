import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {exportFormat,prepareImport} from './interop.mjs';
import {documentSession} from './model.mjs';
import {exportAssets} from './cubism-assets.mjs';
import {sampleTrack} from './value-curve.mjs';
import {readCurve} from './cubism-curves.mjs';
import {evaluateFrames} from './capture-timeline.mjs';
import {queryAsset} from './interop-asset-query.mjs';
import {briefReport} from './interop-asset-report.mjs';
import {readExchangeZip} from './cubism-files.mjs';

const example=name=>JSON.parse(readFileSync(new URL('./examples/'+name,import.meta.url),'utf8'));
const project=()=>example('crystal.svgrig.json');
const lookOptions={id:'look',layer:'shot',start:1.4,map:{Openness:{target:'blink',source:[0,1],invert:true}}};

test('水晶精灵按局部修正眼睑，导出区分静态表情与完整片段，保留原控制、事件和撤销',async()=>{
  const model=project(),original=structuredClone(model.animation.tracks);
  const asset=example('ai-look.motion3.json'),mode='cubism-motion3';
  const session=documentSession(model);
  const failed=prepareImport(model,mode,asset,{});
  assert.equal(briefReport(failed.report,['issues','Openness']).matched,1);
  const {command,report}=prepareImport(model,mode,asset,lookOptions);
  assert.equal(briefReport(report).issues,0);
  session.dispatch(command);
  const [take]=model.animation.clips;
  const [scheduled]=queryAsset('',{format:'studio',data:model},['events','look']).rows;
  assert.equal(scheduled.time,.6);assert.equal(scheduled.first,2);assert.equal(scheduled.layer,'shot');
  assert.equal(sampleTrack(take.tracks.blink,.6),1);
  assert.equal(sampleTrack(take.tracks.yaw,.6),15);
  assert.deepEqual(model.animation.tracks,original);
  assert.deepEqual(exportFormat(model,mode).data.UserData,asset.UserData);
  const still=exportFormat(model,'cubism-exp3',{time:.6});
  assert.equal(briefReport(still.report).issues,3);
  const written=JSON.parse(JSON.stringify(still.data));
  assert.deepEqual(written.Parameters.map(r=>[r.Id,r.Value]),[['ParamAngleX',25],['Openness',0]]);
  const zip=await exportAssets(model);
  const copy=project(),next=documentSession(copy);
  const contents=await readExchangeZip(zip.file);
  const clips=queryAsset('',{format:'cubism-model3',data:contents},['clips','look']);
  assert.equal(clips.matched,1);
  assert.equal(clips.rows[0].events,1);
  const events=queryAsset('',{format:'cubism-model3',data:contents},['events','look']);
  assert.equal(events.matched,1);assert.equal(events.rows[0].time,.6);
  const imported=prepareImport(copy,'cubism-model3',contents);
  assert.equal(briefReport(imported.report).issues,0);
  next.dispatch(imported.command);
  const [again]=copy.animation.clips;
  assert.deepEqual(again.events,take.events);
  for(const id of ['blink','yaw'])for(let i=0;i<=240;i++){
    const get=clip=>sampleTrack(clip.tracks[id],i/200);
    assert.ok(Math.abs(get(take)-get(again))<1e-10);
  }
  session.dispatch({op:'undo'});
  assert.equal(model.animation.clips?.length??0,0);
  assert.equal(model.animation.layers?.length??0,0);
  assert.deepEqual(model.animation.tracks,original);
});

test('主轴直接键按原循环、曲线和事件回读，无片段工程也能反复修改',()=>{
  const model=project();
  const master=model.animation;
  master.events=[{id:'point',time:1.25,name:'spark'}];
  const original=structuredClone(master);
  const mode='cubism-motion3',opt={main:true};
  const {data,report}=exportFormat(model,mode,opt);
  assert.deepEqual(report.losses,[]);
  assert.equal(data.Meta.Loop,true);
  assert.deepEqual(data.UserData,[{Time:1.25,Value:'spark'}]);
  assert.equal(data.Curves.length,4);
  assert.deepEqual(master,original);
  const copy=structuredClone(model);
  const session=documentSession(copy);
  session.dispatch(prepareImport(copy,mode,data,{id:'back'}).command);
  const [clip]=copy.animation.clips;
  assert.equal(clip.mix.loop,true);
  assert.equal(clip.events[0].time,1.25);
  for(const [id,keys] of Object.entries(original.tracks))for(let i=0;i<=960;i++){
    const t=i/240;
    assert.ok(Math.abs(sampleTrack(keys,t)-sampleTrack(clip.tracks[id],t))<2e-8,id+' '+t);
  }
  master.loop=false;
  assert.equal(exportFormat(model,mode,opt).data.Meta.Loop,false);
  const still=exportFormat(model,'cubism-exp3',{main:true,time:1,map:{yaw:'ParamAngleX'}});
  assert.equal(still.data.Parameters.find(r=>r.Id==='ParamAngleX').Value,18);
  assert.throws(()=>exportFormat(model,mode,{main:true,id:'back'}),e=>e.at==='asset.options.id');
  assert.throws(()=>exportFormat(model,mode,{main:'yes'}),e=>e.at==='asset.options.main');
  assert.throws(()=>exportFormat(model,mode,{id:'missing'}),e=>e.at==='asset.options.id'&&e.hint.includes('clips'));
  assert.equal(briefReport(exportFormat(model,'cubism-exp3',{...opt,time:5}).report,['issues','末帧']).matched,1);
  assert.throws(()=>exportFormat(model,mode,{main:true,map:{yaw:{target:'wrong'}}}),e=>e.at==='asset.options.map');
});

test('主轴导出对混合层、物理、联动、循环跨边和非文本事件列出损失',()=>{
  const animation={duration:1,layers:[{id:'talk'},{id:'unused',enabled:false}],tracks:{spin:[[0,170],[1,-170]]},
    events:[{id:'call',name:'action',time:.5,payload:{type:'launch',value:42}}]};
  const rig={parameters:{spin:{repeat:true,min:-180,max:180}},physics:[{}],sliders:[{}]};
  const data={animation,rig};
  const motion=exportFormat(data,'cubism-motion3',{main:true});
  assert.equal(motion.report.losses.length,5);
  for(const name of ['talk','spin','call','物理','滑块'])assert.equal(briefReport(motion.report,['issues',name]).matched,1);
  assert.deepEqual(motion.data.UserData,[{Time:.5,Value:'action'}]);
  const still=exportFormat(data,'cubism-exp3',{main:true,time:.5});
  assert.equal(still.data.Parameters[0].Value,180);
});

test('主轴直轨提示未合入的层，单独烘焙混合结果后核对四通道和触发点',()=>{
  const model=project(),session=documentSession(model),mode='cubism-motion3';
  session.dispatch(prepareImport(model,mode,example('ai-look.motion3.json'),lookOptions).command);
  const {report}=exportFormat(model,mode,{main:true});
  assert.equal(briefReport(report,['issues','shot']).matched,1);
  const [event]=queryAsset('',{format:'studio',data:model},['events','look']).rows;
  const channels=['yaw','pitch','roll','blink'];
  session.dispatch({op:'batch',commands:[
    {op:'motion-bake',id:'mix',channels,fps:120,tolerance:.001,protectChanges:true},
    {op:'motion-event',clip:'mix',id:event.name,time:event.first}
  ]});
  const {data}=exportFormat(model,mode,{id:'mix'});
  assert.deepEqual(data.UserData,[{Time:2,Value:'look'}]);
  const rows=data.Curves.map(row=>[row.Id,readCurve(row.Segments)]);
  assert.equal(rows.length,4);
  const times=Array.from({length:1321},(_,i)=>({time:i/330}));
  for(const {pose,time} of evaluateFrames(model,times))for(const [id,keys] of rows){
    const error=Math.abs(sampleTrack(keys,time)-pose[id]);
    assert.ok(error<(id==='yaw' ? .0022 : .001),id+' '+time+' '+error);
  }
});

test('按首次触发时间查倒放和循环事件，不把未排入混合层的键当作主轴事件',()=>{
  const key={id:'bell',name:'chime',time:.25,payload:{file:'private'}};
  const clip={id:'take',duration:1,events:[key]};
  const layer={id:'reverse',clip:clip.id,start:1,end:3,rate:-1,offset:1,loop:true,enabled:true,weight:1,fadeIn:0,fadeOut:0};
  const animation={clips:[clip,{...clip,id:'free'}],layers:[layer]};
  const source={format:'studio',data:{animation,rig:{}}};
  const page=queryAsset('',source,['events','chime']);
  assert.deepEqual(page.rows,[{clip:'take',id:'bell',name:'chime',time:.25,first:1.75,layer:'reverse'},
    {clip:'free',id:'bell',name:'chime',time:.25}]);
  const spine={format:'spine-4.2',data:{animations:{step:{events:[{name:'heel',string:'land'}]}}}};
  assert.deepEqual(queryAsset('',spine,['events','heel']).rows,[{clip:'step',name:'heel',time:0,value:'land'}]);
});
