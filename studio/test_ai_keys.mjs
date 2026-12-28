import test from 'node:test';
import assert from 'node:assert/strict';
import {modelingFixture} from './test_modeling_fixture.mjs';
import {documentSession} from './model.mjs';
import {findItems,sampleItems} from './ai-query.mjs';
import {prepareEdit} from './ai-task.mjs';

const curve=[.18,.56,.75,1];
function clipScene(){
  const s=documentSession(modelingFixture());
  s.dispatch({op:'motion-clip',id:'reach',duration:1,tracks:{
    bend:[[0,0],[.2,12,curve],[.4,15],[.7,10],[1,0]],turn:[[0,0],[.5,8],[1,0]]}});
  s.dispatch({op:'property-set',clip:'reach',id:'spin',value:{
    kind:'bone',target:'upper',channel:'angle',keys:[[0,0],[.5,3,'step'],[1,0]]}});
  for(const [id,start] of [['first',0],['second',2]])
    s.dispatch({op:'motion-layer',id,clip:'reach',start,end:start+1});
  return s;
}

test('局部采样时关键词不误中插值名的片段，仍可按完整插值名查轨道',()=>{
  const s=clipScene();
  for(const [id,channel] of [['earR','x'],['earL','y'],['tail','scaleX']])
    s.dispatch({op:'property-set',clip:'reach',id,value:{
      kind:'bone',target:'upper',channel,keys:[[0,1],[1,2]]}});
  s.dispatch({op:'material-set',owner:'clip',clip:'reach',id:'glow',value:{target:'textile',keys:[{at:0},{at:1}]}});
  const find=(q,kind='tracks')=>findItems(s.model,{kind,clip:'reach',q,at:.25}).items;
  assert.deepEqual(find('EaR').map(r=>r.id).sort(),['earL','earR']);
  assert.equal(find('ear','materials').length,0);
  assert.equal(find('LINEAR','materials')[0].id,'glow');
  assert.ok(find('linear').some(r=>r.ease==='linear'));
  assert.deepEqual(find(['ear','tail']).map(r=>r.id).sort(),['earL','earR','tail']);
});

test('按帧查邻近键，保留非整帧、不改原曲线，片段时钟与主轴分开',()=>{
  const s=clipScene(),m=s.model;
  const query={kind:'tracks',clip:'reach',q:'bend',frame:12,fps:60};
  const [bend]=findItems(m,query).items;
  assert.deepEqual(bend.frames,[[0,0,'smooth'],[12,12,'bezier'],[24,15,'smooth']]);
  assert.equal(bend.around,undefined);
  assert.deepEqual(findItems(m,{kind:'tracks',clip:'reach',q:'bend',at:.2}).items[0].around[1][2],curve);
  const atRate=findItems(m,{...query,fps:'30000/1001',frame:6});
  assert.equal(atRate.fps,'30000/1001');
  assert.equal(atRate.items[0].frames[0][0],.2*(30000/1001));
  const flat=findItems(m,{...query,q:'spin',detail:'table'});
  assert.deepEqual(flat.rows[0][flat.cols.indexOf('frames')][1],[30,3,'step']);
  for(const bad of [{fps:0},{frame:-1},{frame:1.5},{frame:61},{fps:null},{fps:undefined},
    {frame:undefined},{at:.2},{kind:'params'},{kind:'materials'}])
    assert.throws(()=>findItems(m,{...query,...bad}),/frame|帧率/);
});

test('按帧查色轨和事件保留颜色分量及同刻事件，查询结果可独立修改',()=>{
  const s=clipScene(),color={at:.25,curve,add:[.5,.2,.1],alpha:.75};
  s.dispatch({op:'material-set',owner:'clip',clip:'reach',id:'glow',value:{target:'textile',keys:[{at:0},color]}});
  for(const name of ['脚步','挥手'])
    s.dispatch({op:'motion-event',clip:'reach',id:'cue-'+name,name,time:.25});
  const m=documentSession(JSON.parse(JSON.stringify(s.model))).model;
  const find=q=>findItems(m,{kind:'tracks',clip:'reach',q,frame:15,fps:60}).items[0].frames;
  assert.deepEqual(find('events'),[[15,'脚步'],[15,'挥手']]);
  const events=findItems(m,{kind:'tracks',clip:'reach',q:'events',at:.25}).items[0];
  assert.deepEqual(events.around,[[.25,'cue-脚步'],[.25,'cue-挥手']]);
  const keys=find('glow');
  assert.deepEqual(keys[1],[15,{add:[.5,.2,.1],alpha:.75},'bezier']);
  keys[1][1].add[0]=5;
  assert.equal(find('glow')[1][1].add[0],.5);
});

test('按秒和帧用同一组邻键的实际插值名过滤，不混入默认值和事件',()=>{
  const s=clipScene(),clip='reach';
  s.dispatch({op:'material-set',owner:'clip',clip,id:'glow',value:{target:'textile',keys:[{at:0},{at:.25,curve}]}});
  s.dispatch({op:'motion-event',clip,id:'cue',name:'step',time:.25});
  s.dispatch({op:'property-set',clip,id:'hold',value:{kind:'bone',target:'upper',channel:'x',
    keys:[[0,0,'inverseStep'],[1,2,'inverseStep']]}});
  const find=(q,time)=>findItems(s.model,{kind:'tracks',clip,q,...time}).items;
  for(const time of [{at:.25},{frame:15,fps:60}]){
    const ids=q=>find(q,time).map(r=>r.id).sort();
    assert.deepEqual(ids('linear'),['glow','spin']);
    assert.deepEqual(ids('BEZIER'),['bend','glow']);
    assert.deepEqual(ids('sMooth'),['bend','turn']);
    assert.deepEqual(ids('step'),['spin']);
    assert.deepEqual(ids(['inverseStep','turn']),['hold','turn']);
    assert.deepEqual(ids(['ear','bez','tep']),[]);
  }
  assert.deepEqual(find('bezier',{at:1}).map(r=>r.id),['glow']);
  assert.equal(findItems(s.model,{kind:'materials',clip,q:'bezier',at:.25}).items[0].id,'glow');
  const compact=JSON.parse(JSON.stringify(find('bend')));
  assert.deepEqual(compact,[{kind:'tracks',id:'bend',keys:5,type:'param',clip}]);
});

test('片段查色保留真实曲线和端值，参数、主轴和同名片段各用自身时间',()=>{
  const s=clipScene(),target='textile',id='ember';
  const keys=[{at:0},{at:.2,curve:'smooth'},{at:.4,add:[.5,.2,.1],alpha:.75,curve},{at:.6},{at:1}];
  for(const source of [{owner:'master'},{owner:'clip',clip:'reach'}])
    s.dispatch({op:'material-set',...source,id,value:{target,keys}});
  s.dispatch({op:'material-set',owner:'parameter',id,value:{target,parameter:'bend',keys:[{at:-1,multiply:[.5,1,1]},{at:0}]}});
  const inspect={kind:'materials',q:target};
  const all=findItems(s.model,inspect).items;
  assert.deepEqual(all.map(r=>r.owner),['parameter','master','clip']);
  assert.ok(all.every(r=>r.around===undefined));
  const query={...inspect,clip:'reach',at:.25};
  const [item]=findItems(s.model,query).items;
  assert.deepEqual(item.around,keys.slice(1,4));
  assert.equal(item.defaultCurve,'linear');
  assert.ok(Math.abs(item.coefficients[3]-.078125)<1e-9);
  item.around[1].curve[0]=9;
  item.around[1].add[2]=-1;
  const local=findItems(s.model,{...query,kind:'tracks',q:id}).items[0];
  assert.equal(local.ease,undefined);
  assert.deepEqual(local.around,keys.slice(1,4));
  assert.deepEqual(local.coefficients,item.coefficients);
  const param=findItems(s.model,{...inspect,q:'bend',at:-2}).items[0];
  assert.deepEqual(param.coefficients,[.5,1,1,0,0,0,1]);
  assert.throws(()=>findItems(s.model,{...query,at:NaN}),/at/);
  assert.throws(()=>findItems(s.model,{...query,clip:'lost'}),/目标片段不存在/);
});

test('query returns only local keys and cannot mutate an authored curve',()=>{
  const s=clipScene(),query={kind:'tracks',q:'bend',clip:'reach',at:.3};
  const item=findItems(s.model,query).items[0];
  assert.equal(item.keys,5);assert.deepEqual(item.span,[0,1]);
  assert.deepEqual(item.around,[[.2,12,curve],[.4,15],[.7,10]]);
  item.around[0][2][0]=.9;
  assert.equal(findItems(s.model,query).items[0].around[0][2][0],.18);
  assert.equal(findItems(s.model,{...query,q:'upper'}).items[0].id,'spin');
  assert.throws(()=>findItems(s.model,{...query,at:1.1}),/at/);
  assert.throws(()=>findItems(s.model,{clip:'reach'}),/tracks/);
  assert.throws(()=>findItems(s.model,{...query,clip:'absent'}),/片段/);
  const huge=Array.from({length:5000},(_,i)=>[i,i+1]);
  s.model.animation.propertyTracks=[{kind:'deform',id:'fold',target:'paper',keys:[[0,huge]]}];
  const row=findItems(s.model,{kind:'tracks',q:'fold',at:0}).items[0];
  assert.deepEqual(row.around,[[0,{length:5000}]]);
  assert.ok(JSON.stringify(row).length<250);
});

test('patch parameter and property keys in a shared clip, preserving curves, layers and undo',()=>{
  const s=clipScene(),before=structuredClone(s.model.animation);
  const {result,draft,command,times}=prepareEdit(s,{keys:{clip:'reach',
    params:{bend:[[.2,17],[.5,21,'linear']]},props:{spin:[[.5,14]]}}});
  assert.deepEqual(times,[.2,.5,2.2,2.5]);
  assert.equal(result.keys.count,3);assert.deepEqual(result.keys.layers,['first','second']);
  assert.deepEqual(s.model.animation,before);
  const clip=draft.model.animation.clips.at(-1);
  assert.deepEqual(clip.tracks.bend,[[0,0],[.2,17,curve],[.4,15],[.5,21,'linear'],[.7,10],[1,0]]);
  assert.deepEqual(clip.propertyTracks[0].keys,[[0,0],[.5,14,'step'],[1,0]]);
  s.dispatch(command);
  const reopened=documentSession(JSON.parse(JSON.stringify(s.model)));
  assert.deepEqual(reopened.model.animation,draft.model.animation);
  const sample=sampleItems(reopened.model,{times:[.2,2.2],params:['bend'],digits:2});
  assert.deepEqual(sample.rows,[[.2,17],[2.2,17]]);
  reopened.dispatch({op:'undo'});assert.deepEqual(reopened.model.animation,before);
  reopened.dispatch({op:'redo'});assert.deepEqual(reopened.model.animation,draft.model.animation);
});

test('master keys use parameter clock precision and failures identify the single row',()=>{
  const model=modelingFixture();
  model.rig.parameters.bend={...model.rig.parameters.bend,timePrecision:'float32'};
  const s=documentSession(model);
  const rows=[[.333,21],[.731,10]];
  const {draft}=prepareEdit(s,{keys:{params:{bend:rows}},expect:[{at:.333,values:{bend:21}}]});
  const query={times:[.333],bones:['upper'],digits:3};
  const value=sampleItems(draft.model,query).rows[0][1];
  assert.ok(value.every(n=>n===+n.toFixed(3)));
  assert.throws(()=>sampleItems(draft.model,{...query,digits:-1}),/digits/);
  for(const tail of [[Math.fround(.333),20],[4,19],[.4,2000],[.4,0,'oops'],[.4,0,null]]){
    assert.throws(()=>prepareEdit(s,{keys:{params:{bend:[rows[0],tail]}}}),e=>e.at==='keys.params.bend[1]');
  }
  assert.equal(s.model.animation.tracks.bend.length,3);
  assert.throws(()=>prepareEdit(s,{keys:{props:{bad:[[0,2]]}}}),/属性轨道/);
});

test('多行并轨与逐次插键等价，保留 float32 原始时刻、出段和无标签片段',()=>{
  for(const clip of [undefined,'reach']){
    const original=clipScene().model;
    const owner=m=>clip?m.animation.clips[0]:m.animation;
    delete owner(original).label;
    original.rig.parameters.bend={...original.rig.parameters.bend,timePrecision:'float32'};
    const first=.2831,rows=[[.95,-8,'inverseStep'],[Math.fround(first),10],[.31,16,curve]];
    owner(original).tracks.bend.splice(clip?2:1,0,[first,-3,'step']);
    const params={bend:rows,turn:[[.125,25],[.16,-6,'linear']]};
    const before=structuredClone(original),s=documentSession(original);
    const slow=documentSession(structuredClone(s.model));
    const commands=Object.entries(params).flatMap(([name,keys])=>keys.map(([time,value,curve])=>
      ({op:'motion-key',clip,name,time,value,curve})));
    slow.dispatch({op:'batch',commands});
    const planned=prepareEdit(s,{keys:{params,clip}});
    assert.deepEqual(s.model,before);
    assert.deepEqual(planned.draft.model.animation,slow.model.animation);
    assert.deepEqual(owner(planned.draft.model).tracks.bend.find(k=>k[0]===first),[first,10,'step']);
    assert.equal(planned.result.keys.count,5);
    assert.equal(planned.command.commands.length,clip?1:2);
    s.dispatch(JSON.parse(JSON.stringify(planned.command)));
    assert.deepEqual(s.model.animation,slow.model.animation);
    const reopened=documentSession(JSON.parse(JSON.stringify(s.model)));
    reopened.dispatch({op:'undo'});assert.deepEqual(reopened.model.animation,before.animation);
    reopened.dispatch({op:'redo'});assert.deepEqual(reopened.model.animation,slow.model.animation);
  }
});

test('一万八千键的试算与保存仅需一个主轴轨道变更，末尾坏键有下标',()=>{
  const s=documentSession(modelingFixture()),count=18000;
  const rows=Array.from({length:count},(_,i)=>[i/30,i%20,'linear']);
  const request={timeline:{reset:true,duration:600},keys:{params:{bend:rows}}};
  const plan=prepareEdit(s,request);
  assert.equal(plan.command.commands.at(-1).op,'track');
  assert.equal(plan.result.keys.count,count);
  assert.equal(plan.times.length,8);
  assert.deepEqual(plan.draft.model.animation.tracks.bend,rows);
  const history=plan.draft.model.history.entries.at(-1);
  assert.equal(history.deltas.filter(d=>d.scope==='track').length,1);
  rows.at(-1)[1]=2000;
  assert.throws(()=>prepareEdit(s,request),e=>e.at==='keys.params.bend[17999]');
  assert.equal(plan.draft.model.animation.tracks.bend.at(-1)[1],19);
  assert.equal(s.model.animation.duration,3);
});

test('骨骼多键与单键持有相同的插值，排序后仍向原请求行报错',()=>{
  const s=clipScene(),clip='reach',before=structuredClone(s.model.animation);
  const spin=[[.86,9,curve],[.5,24],[.035,10,'linear']];
  const request={keys:{clip,props:{spin}}};
  const plan=prepareEdit(s,request);
  assert.equal(plan.command.commands.length,1);
  assert.equal(plan.command.commands[0].op,'property-set');
  const slow=documentSession(structuredClone(s.model));
  for(const [time,value,ease] of spin){
    slow.dispatch({op:'property-key',clip,id:'spin',time,value,curve:time===.5?'step':ease});
  }
  assert.deepEqual(plan.draft.model.animation,slow.model.animation);
  assert.deepEqual(s.model.animation,before);
  const apply=rows=>prepareEdit(s,{keys:{clip,props:{spin:rows}}});
  for(const row of [[.9,null],[2,1],[.9,1,'bad'],[.9,1,null],[.5,8]]){
    assert.throws(()=>apply([spin[1],row,spin[2]]),e=>e.at==='keys.props.spin[1]');
  }
  s.dispatch(plan.command);
  s.dispatch({op:'undo'});
  assert.deepEqual(s.model.animation,before);
});

test('修形轨成批更新仍校验拓扑并保留没改的点和原撤销记录',()=>{
  const s=documentSession(modelingFixture());
  const offsets=dy=>s.model.rig.skins[0].mesh.vertices.map((_,i)=>[0,i===4?dy:0]);
  s.dispatch({op:'property-set',id:'hem',value:{kind:'deform',target:'woven',channel:'offsets',
    keys:[[0,offsets(0)],[.5,offsets(2),'linear'],[3,offsets(0)]]}});
  const before=structuredClone(s.model);
  const options=hem=>({keys:{props:{hem}}});
  const plan=prepareEdit(s,options([[.5,offsets(4)],[1.5,offsets(-3),curve]]));
  assert.deepEqual(s.model,before);
  const row=m=>m.animation.propertyTracks.find(t=>t.id==='hem');
  assert.equal(row(before).topology,row(plan.draft.model).topology);
  assert.deepEqual(row(plan.draft.model).keys,[[0,offsets(0)],[.5,offsets(4),'linear'],[1.5,offsets(-3),curve],[3,offsets(0)]]);
  assert.throws(()=>prepareEdit(s,options([[2.25,[]],[.5,offsets(1)]])),e=>e.at==='keys.props.hem[0]');
  s.dispatch(plan.command);
  s.dispatch({op:'undo'});
  assert.deepEqual(s.model.animation,before.animation);
});

test('吸附只改容差内的原键，预览和主轴取景使用实际写入时刻',()=>{
  const s=clipScene(),before=structuredClone(s.model);
  const keys={clip:'reach',snap:.02,params:{bend:[[.21,17],[.68,-8]]},props:{spin:[[.51,14]]}};
  const spec=structuredClone(keys);
  const result=prepareEdit(s,{keys});
  assert.deepEqual(result.times,[.2,.5,.7,2.2,2.5,2.7]);
  assert.deepEqual(result.result.keys.snapped,{moved:3,first:[
    {kind:'params',id:'bend',from:.21,to:.2},{kind:'params',id:'bend',from:.68,to:.7},{kind:'props',id:'spin',from:.51,to:.5}]});
  assert.deepEqual(result.draft.model.animation.clips[0].tracks.bend,[[0,0],[.2,17,curve],[.4,15],[.7,-8],[1,0]]);
  assert.deepEqual(keys,spec);
  assert.deepEqual(s.model,before);
  const exact=prepareEdit(s,{keys:{...keys,snap:0,params:{bend:[[.2,17],[.7,-8]]},props:{spin:[[.5,14]]}}});
  assert.deepEqual(result.command,exact.command);
  const unsnapped=prepareEdit(s,{keys:{clip:'reach',params:{bend:[[.21,17]]}}});
  assert.equal(unsnapped.draft.model.animation.clips[0].tracks.bend.length,6);
  s.dispatch(result.command);
  s.dispatch({op:'undo'});
  assert.deepEqual(s.model.animation,before.animation);
});

test('吸附拒绝等距、缺键、越界、多键撞同一时刻和同批删除',()=>{
  const s=clipScene(),before=structuredClone(s.model);
  const attempt=(snap,rows)=>prepareEdit(s,{keys:{clip:'reach',snap,params:{bend:rows}}});
  assert.throws(()=>attempt(.1,[[.3,7]]),e=>e.at==='keys.params.bend[0]'&&/距离相同/.test(e.message));
  for(const limit of [-1,null,'5',true,Infinity])assert.throws(()=>attempt(limit,[[.2,1]]),/snap/);
  for(const rows of [[[.28,1]],[[1.001,1]],[[-.001,1]],[[.19,7],[.2,8]]]){
    assert.throws(()=>attempt(.02,rows),e=>/keys.params.bend/.test(e.at));
  }
  assert.throws(()=>attempt(0,[[.201,7]]),/已有键/);
  assert.throws(()=>prepareEdit(s,{keys:{snap:.01,params:{turn:[[1.5,5]]}},
    ops:[{op:'motion-key-remove',name:'turn',time:1.5}]}),/已有键/);
  assert.deepEqual(s.model,before);
});

test('吸附采用已有单精度时钟，起始姿态和校样都落到真实键',()=>{
  const model=modelingFixture();
  model.rig.parameters.turn={...model.rig.parameters.turn,timePrecision:'float32'};
  model.animation.tracks.turn[1][0]=1.234567;
  const s=documentSession(model);
  const t=Math.fround(1.234567);
  const {draft,times}=prepareEdit(s,{keys:{snap:.01,firstPose:true,params:{turn:[[.007,2],[t,11]]}}});
  assert.equal(draft.model.pose.turn,2);
  assert.deepEqual(draft.model.animation.tracks.turn,[[0,2],[1.234567,11],[3,0]]);
  assert.ok(times.includes(1.234567));
  assert.equal(prepareEdit(s,{keys:{snap:0,params:{turn:[[t,4]]}}}).result.keys.snapped.moved,1);
});

test('按骨骼和通道续写共享片段，保留旧轨编号与插值，新轨可按局部静止位置建键',()=>{
  const s=clipScene(),before=structuredClone(s.model.animation);
  const {draft,times,result,command}=prepareEdit(s,{keys:{clip:'reach',times:[0,.5,1],
    columns:{turn:[null,10,null]},bones:{upper:{dAngle:[null,15,null],dy:[0,-12,0]}}}});
  assert.equal(result.keys.count,5);
  assert.deepEqual(times,[0,.5,1,2,2.5,3]);
  const tracks=draft.model.animation.clips.at(-1).propertyTracks;
  assert.deepEqual(tracks.map(t=>t.id),['spin','upper.y']);
  assert.deepEqual(tracks[0].keys,[[0,0],[.5,15,'step'],[1,0]]);
  assert.deepEqual(tracks[1].keys,[[0,50],[.5,38],[1,50]]);
  assert.deepEqual(draft.model.animation.propertyTracks,before.propertyTracks);
  s.dispatch(command);
  const reopened=documentSession(JSON.parse(JSON.stringify(s.model)));
  const repaired=prepareEdit(reopened,{keys:{clip:'reach',snap:.01,bones:{upper:{angle:[[.503,12]]}}}});
  assert.equal(repaired.result.keys.snapped.moved,1);
  assert.deepEqual(repaired.times,[.5,2.5]);
  assert.deepEqual(repaired.draft.model.animation.clips.at(-1).propertyTracks[0].keys[1],[.5,12,'step']);
  reopened.dispatch({op:'undo'});
  assert.deepEqual(reopened.model.animation,before);
  reopened.dispatch({op:'redo'});
  assert.deepEqual(reopened.model.animation,draft.model.animation);
});

test('按骨骼改键拒绝属性轨冲突、错误吸附和同批目标替换，列下标保留空格',()=>{
  const s=clipScene(),clip='reach';
  s.dispatch({op:'property-set',clip,id:'upper.x',value:{kind:'bone',target:'lower',channel:'x',keys:[[0,49]]}});
  const before=structuredClone(s.model);
  const change=(upper,extra={},ops)=>prepareEdit(s,{keys:{clip,bones:{upper},...extra},ops});
  assert.throws(()=>change({dx:[[0,2]]}),/占用/);
  assert.throws(()=>change({angle:[[0,0]],dAngle:[[1,5]]}),/同一属性/);
  assert.throws(()=>change({angle:[[0,0]]},{props:{spin:[[1,3]]}}),/同一属性/);
  assert.throws(()=>change({dy:[0,null,4]},{times:[0,.5,1],snap:0}),e=>e.at==='keys.bones.upper.dy[0]');
  assert.throws(()=>change({scaleY:[1,null,0]},{times:[0,.5,1]}),e=>e.at==='keys.bones.upper.scaleY[2]');
  assert.throws(()=>change({dAngle:[null,null,4]},{times:[0,.5,.8],snap:0}),e=>e.at==='keys.bones.upper.dAngle[2]');
  assert.throws(()=>change({angle:[[0,1]]},{snap:0},[{op:'property-set',clip,id:'spin',value:{target:'lower'}}]),/目标骨骼/);
  assert.deepEqual(s.model,before);
});
