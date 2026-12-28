import test from 'node:test';
import assert from 'node:assert/strict';
import {modelingFixture} from './test_modeling_fixture.mjs';
import {documentSession,sample} from './model.mjs';
import {propertiesAt} from './property-sampler.mjs';
import {sampleTrack} from './value-curve.mjs';
import {prepareEdit} from './ai-task.mjs';

function compare(a,b,range,ease='smooth',precision){
  let peak=0;
  const times=[...range,...Array.from({length:3001},(_,i)=>i/1000)];
  for(const t of times){
    if(t>range[0]&&t<range[1])continue;
    const at=keys=>sampleTrack(keys,t,ease,precision);
    peak=Math.max(peak,Math.abs(at(a)-at(b)));
  }
  assert.ok(peak<1e-7,'窗外峰差 '+peak);
}

test('改一个参数键，两端既有缓动、各类阶跃、过冲和同段切分都保持原样',()=>{
  for(const curve of ['linear','smooth','step','inverseStep',[.19,1.1,.85,-.4],[0,.1,1,.7]]){
    const m=modelingFixture();
    const before=m.animation.tracks.turn=[[0,-12,curve],[3,22]];
    const s=documentSession(m);
    const keys={fps:60,guard:[45,120],params:{turn:[[90,32]]}};
    const {command,times,draft}=prepareEdit(s,{keys});
    assert.ok(times.includes(.75)&&times.includes(2));
    assert.equal(sample(draft.model,1.5).turn,32);
    compare(before,draft.model.animation.tracks.turn,[.75,2]);
    s.dispatch(command);
    const reopened=documentSession(JSON.parse(JSON.stringify(s.model)));
    reopened.dispatch({op:'undo'});
    assert.deepEqual(reopened.model.animation.tracks.turn,before);
    reopened.dispatch({op:'redo'});
    assert.deepEqual(reopened.model.animation,draft.model.animation);
  }
});

test('吸附仍按原键，指定的两端只增加必要的支撑点，参数轨首尾延续原值',()=>{
  const m=modelingFixture();
  m.animation.tracks.bend=[[.4,3],[1.49,10],[2.3,15]];
  const s=documentSession(m);
  const {draft,result}=prepareEdit(s,{keys:{guard:[.3,2.4],snap:.02,params:{bend:[[1.5,25]]}}});
  assert.deepEqual(draft.model.animation.tracks.bend.map(k=>k.slice(0,2)),[[.3,3],[.4,3],[1.49,25],[2.3,15],[2.4,15]]);
  assert.equal(result.keys.snapped.first[0].to,1.49);
  assert.equal(result.keys.count,1);
  const exact=prepareEdit(s,{keys:{guard:[.4,2.3],params:{bend:[[1.49,25]]}}});
  assert.equal(exact.command.commands.length,1);
  assert.deepEqual(exact.draft.model.animation.tracks.bend,[[.4,3],[1.49,25],[2.3,15]]);
});

test('骨骼局部键同时保护平移和旋转，兼容单精度，属性首键之前仍未生效',()=>{
  const s=documentSession(modelingFixture());
  for(const channel of ['x','angle']){
    s.dispatch({op:'property-set',id:channel,value:{kind:'bone',target:'upper',channel,
      timePrecision:'float32',keys:[[.2,1],[1.5,20,[.2,0,.6,.3]],[2.45,4]]}});
  }
  const spec={guard:[.8,2.1],bones:{upper:{angle:[[1.5,16]],x:[[1.5,28]]}}};
  const {draft}=prepareEdit(s,{keys:spec});
  for(const [i,track] of draft.model.animation.propertyTracks.entries()){
    assert.equal(track.keys.length,5);
    compare(s.model.animation.propertyTracks[i].keys,track.keys,spec.guard,'linear','float32');
  }
  assert.throws(()=>prepareEdit(s,{keys:{...spec,guard:[.1,2.2]}}),/边界/);
});

test('单精度时间朝窗内取整，边界与紧邻外侧不会提前阶跃',()=>{
  for(const left of [true,false]){
    const m=modelingFixture();
    m.rig.parameters.turn.timePrecision='float32';
    const prior=[[0,0,left?'inverseStep':'linear'],[2,10]];
    m.animation.tracks.turn=prior;
    m.animation.propertyTracks=[{id:'shift',kind:'bone',target:'upper',channel:'x',timePrecision:'float32',keys:structuredClone(prior)}];
    const guard=left?[7,15]:[2,8],rows=left?[[10,32]]:[[5,32,'step']];
    const {draft}=prepareEdit(documentSession(m),{keys:{fps:10,guard,params:{turn:rows},bones:{upper:{x:rows}}}});
    for(const k of [0,1]){
      const edge=guard[k]/10;
      for(const t of [edge,edge+(k?1:-1)*1e-9]){
        assert.equal(sample(draft.model,t).turn,sample(m,t).turn);
        assert.equal(propertiesAt(draft.model,t).bones.upper.x,propertiesAt(m,t).bones.upper.x);
      }
    }
    const at=rows[0][0]/10;
    assert.equal(sample(draft.model,at).turn,32);
    assert.equal(propertiesAt(draft.model,at).bones.upper.x,32);
  }
});

test('单精度可用时刻不足时不挤掉保护键',()=>{
  const m=modelingFixture();
  m.rig.parameters.turn.timePrecision='float32';
  m.animation.tracks.turn=[[0,0],[2,10]];
  const s=documentSession(m);
  assert.throws(()=>prepareEdit(s,{keys:{guard:[.7,1],params:{turn:[[Math.fround(.70000004),12]]}}}),{at:'keys.guard'});
  assert.deepEqual(m.animation.tracks.turn,[[0,0],[2,10]]);
});

test('边界撞键、重复吸附、缺失原轨和非标量轨都会拒写整批',()=>{
  const s=documentSession(modelingFixture()),before=structuredClone(s.model);
  const attempt=opts=>prepareEdit(s,{keys:{guard:[1,2],params:{turn:[[1.5,0]]},...opts}});
  for(const guard of [[0],[1,1],[0,4],[1.5,2],[1,1.5],[-1,2],false,null,['0',2]])
    assert.throws(()=>attempt({guard}),/guard/);
  assert.throws(()=>attempt({fps:30,guard:[20.1,60]}),/guard/);
  assert.throws(()=>attempt({member:'Param'}),/member/);
  assert.throws(()=>attempt({snap:.02,params:{turn:[[1.49,10],[1.5,20]]}}),/两次/);
  assert.throws(()=>attempt({bones:{upper:{x:[[1.5,12]]}}}),/已有键/);
  assert.deepEqual(s.model,before);
});
