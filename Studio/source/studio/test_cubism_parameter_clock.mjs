import test from 'node:test';
import assert from 'node:assert/strict';
import {base,archive,reopen} from './test_cubism_channel_fixture.mjs';
import {prepareImport,exportFormat} from './interop.mjs';
import {createInstance,loadModel} from './web-runtime.mjs';
import {sampleMotion} from './motion-runtime.mjs';

const exp='cubism-exp3',motion='cubism-motion3';
const clock=Math.fround(.3);
const cut=(model,time,id='turn')=>Object.fromEntries(exportFormat(model,exp,{id,time}).data.Parameters.map(row=>[row.Id,row.Value]));

function scene(){
  const s=base();
  for(const [id,value] of [['spin',{min:-180,max:180,default:0,repeat:true}],['badge',{min:0,max:1,default:0,timePrecision:'float32'}]])
    s.dispatch({op:'param.set',id,value});
  s.dispatch({op:'motion-clip',id:'turn',duration:1,tracks:{
    spin:[[0,170,'linear'],[1,-170]],badge:[[0,0,'step'],[.3,1,'step']]}});
  return s;
}
function play(s){
  s.dispatch({op:'motion-settings',duration:1,loop:false});
  s.dispatch({op:'motion-layer',id:'run',clip:'turn',start:0,end:1});
  return s;
}

test('Cubism 快照 · 原生片段与重开包都按播放器短跨边和单精度时钟取值',async()=>{
  const source=scene(),back=reopen(await archive(source.model)).dest;
  const times=[...Array.from({length:241},(_,i)=>i/240),clock-Number.EPSILON,clock,clock+Number.EPSILON];
  for(const s of [source,back]){
    const {model}=play(s),actor=createInstance(loadModel(model));
    try{
      for(const t of times){
        const snapshot=cut(model,t),pose=actor.seek(t).pose;
        assert.ok(Math.abs(snapshot.spin-pose.spin)<1e-10);
        assert.equal(snapshot.badge,pose.badge);
      }
    }finally{actor.dispose();}
    assert.deepEqual(cut(model,.5),{spin:180,badge:1});
    assert.deepEqual(cut(model,.3),{spin:176,badge:0});
    assert.equal(cut(model,clock).badge,1);
  }
});

test('Cubism 快照 · 直写短跨边保留键并提示，整圈、普通片段及阶跃不误报',()=>{
  const s=scene(),write=()=>exportFormat(s.model,motion,{id:'turn'});
  assert.match(write().report.losses.join(),/spin.*同周期/);
  assert.deepEqual(write().data.Curves[0].Segments,[0,170,0,1,-170]);
  const {badge}=s.model.animation.clips[0].tracks;
  for(const [a,b,ease] of [[-180,180,'linear'],[10,30,'linear'],[170,-170,'step'],[170,-170,'inverseStep']]){
    s.dispatch({op:'motion-clip',id:'turn',tracks:{spin:[[0,a,ease],[1,b]],badge}});
    assert.deepEqual(write().report.losses,[]);
  }
});

function expression(s,params){
  const data={Type:'Live2D Expression',FadeInTime:0,FadeOutTime:0,Parameters:params};
  const {command}=prepareImport(s.model,exp,data,{id:'turn',duration:1});
  return command.commands[0];
}

test('Cubism 快照 · 乘法、加法和眨眼副通道继续使用各自标量时钟',()=>{
  const s=base();
  for(const id of ['blink','up','amplitude'])
    s.dispatch({op:'param.set',id,value:{min:0,max:1,default:id==='amplitude' ? .2 : 0,timePrecision:'float32'}});
  const input=expression(s,[{Id:'ParamEyeLOpen',Value:1,Blend:'Overwrite'},
    {Id:'ParamEyeROpen',Value:.8,Blend:'Overwrite'},{Id:'up',Value:0,Blend:'Add'},
    {Id:'amplitude',Value:1,Blend:'Multiply'}]);
  input.tracks={blink:[[0,0,'step'],[.3,.8]],up:[[0,0,'step'],[.3,.6]],amplitude:[[0,1,'step'],[.3,2]]};
  input.mix.channels.blink.partner.keys=[[0,.2,'step'],[.3,.6]];
  s.dispatch(input);play(s);
  const values=cut(s.model,.3);
  assert.deepEqual(values,{ParamEyeLOpen:1,ParamEyeROpen:.4,up:.6,amplitude:2});
  const pose=sampleMotion(s.model,.3);
  assert.equal(pose.blink,.3);
  assert.equal(pose.up,.6);
  assert.equal(pose.amplitude,.4);
});

test('Cubism 快照 · 外改落在阶跃左侧时不假报成功，按回执的实际时刻再取样可命中原键',async()=>{
  const s=base();
  s.dispatch({op:'param.set',id:'badge',value:{min:0,max:1,timePrecision:'float32'}});
  const input=expression(s,[{Id:'badge',Value:0,Blend:'Overwrite'}]);
  input.tracks.badge=[[0,0,'step'],[.3,1]];
  s.dispatch(input);
  for(const t of [.3,clock]){
    const pack=await archive(s.model,{time:t}),row=pack.assets.find(a=>a.role==='expression');
    assert.equal(row.data.Parameters[0].Value,t===clock?1:0);
    row.data.Parameters[0].Value=.75;
    const {dest,report}=reopen(pack);
    const issue=report.clips[0].losses.join();
    assert.equal(dest.model.animation.clips[0].tracks.badge.length,2);
    if(t===clock){
      assert.match(issue,/更新一键/);
      assert.equal(cut(dest.model,t).badge,.75);
    }else{
      assert.match(issue,/float32.*0\.30000001192092896.*保留原时间键/);
      assert.equal(cut(dest.model,t).badge,0);
      assert.equal(cut(dest.model,clock).badge,1);
    }
  }
});
