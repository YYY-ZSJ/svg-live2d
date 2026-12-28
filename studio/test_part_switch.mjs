import test from 'node:test';
import assert from 'node:assert/strict';
import {blankProject} from './project-settings.mjs';
import {documentSession} from './model.mjs';
import {sampleTrack} from './value-curve.mjs';
import {switchPlan,switchTracks} from './part-switch.mjs';

const group={id:'右手',fade:.4,members:[{parameter:'Palm',links:['Cuff']},{parameter:'Fist'},{parameter:'Point'}]};
const events=[[0,'Palm'],[1,'Fist'],[1.1,'Fist'],[1.2,'Point'],[3.8,'Palm']];
const targets={Palm:'a',Cuff:'trim',Fist:'b',Point:'c'};
function fixture(){
  const m=blankProject('换手',120,80);
  for(const id of Object.values(targets))m.source.svg.push(['rect',{id,width:'30',height:'20'}]);
  return documentSession(m);
}
const close=(x,y)=>assert.ok(Math.abs(x-y)<1e-9,x+' vs '+y);

test('mid-fade switches carry the current distribution and links through a shortened tail',()=>{
  const t=switchTracks(group,events,4),at=(id,time)=>sampleTrack(t[id],time);
  for(let n=0;n<=1920;n++){
    const time=n/480;
    close(at('Palm',time)+at('Fist',time)+at('Point',time),1);
    close(at('Cuff',time),at('Palm',time));
  }
  close(at('Fist',1.2),.5);close(at('Palm',1.4),.25);close(at('Point',1.4),.5);
  close(at('Fist',1.4),.25);close(at('Point',4),.5);
  t.Cuff[0][1]=0;assert.equal(t.Palm[0][1],1);
  const d=switchTracks({...group,fade:0},[[0,'Fist'],[1,'Point'],[4,'Palm']],4);
  close(sampleTrack(d.Fist,.999999),1);close(sampleTrack(d.Point,1),1);close(sampleTrack(d.Palm,4),1);
});

test('parameter creation, bindings, switching, rename, undo and redo use one normal transaction',()=>{
  const s=fixture(),m=s.model;
  s.dispatch({op:'composite.set',value:{id:'trim',target:'trim',mode:'multiply',alpha:.6}});
  const before=structuredClone(m.rig),cmd=switchPlan(m,group,{targets,events});
  s.preview(cmd);assert.deepEqual(m.rig,before);
  s.dispatch(cmd);
  assert.deepEqual(m.pose,{Palm:1,Cuff:1,Fist:0,Point:0});
  assert.deepEqual(m.rig.composites[0],{id:'trim',target:'trim',mode:'multiply',alpha:.6,parameter:'Cuff'});
  const saved=structuredClone(m.rig);
  s.dispatch({op:'undo'});assert.deepEqual(m.rig,before);
  s.dispatch({op:'redo'});assert.deepEqual(m.rig,saved);
  s.dispatch({op:'param.rename',map:{Palm:'张手',Cuff:'花边'}});
  const r=documentSession(JSON.parse(JSON.stringify(m))).model;
  assert.deepEqual(r.rig.partSwitches[0].members[0],{parameter:'张手',links:['花边']});
  assert.deepEqual(r.animation.tracks.张手,r.animation.tracks.花边);
  assert.throws(()=>s.dispatch({op:'param.remove',id:'张手'}));
});

test('writing to a clip is isolated from master tracks and preserves companions',()=>{
  const s=fixture(),m=s.model;
  s.dispatch(switchPlan(m,group,{events,targets}));
  const main=structuredClone(m.animation.tracks);
  assert.throws(()=>switchPlan(m,group,{events}),/已有关键帧/);
  s.dispatch({op:'param.set',id:'turn',value:{min:-1,max:1}});
  s.dispatch({op:'motion-clip',id:'close',duration:2,tracks:{turn:[[0,0],[1,1]]}});
  s.dispatch(switchPlan(m,group,{clip:'close',events:[[.2,'Fist']]}));
  const clip=m.animation.clips[0];
  assert.deepEqual(main,m.animation.tracks);
  assert.equal(clip.tracks.turn.at(-1)[1],1);close(sampleTrack(clip.tracks.Fist,.4),.5);
  assert.throws(()=>switchPlan(m,group,{clip:'close',events:[[1,'Point']]}),/已有关键帧/);
});

test('misbound targets, repeated channels, invalid dates and partial group edits never damage the source',()=>{
  const s=fixture(),m=s.model;
  for(const changes of [[[1,'Fist'],[1,'Palm']],[[NaN,'Fist']],[[0,'Unknown']],[[5,'Palm']],[],[null]]){
    assert.throws(()=>switchPlan(m,group,{events:changes}));
  }
  assert.throws(()=>switchPlan(m,group,{targets:{...targets,Palm:'trim'}}),/同一绘片/);
  assert.throws(()=>s.dispatch(switchPlan(m,group,{targets:{...targets,Fist:'missing'}})));
  assert.deepEqual(m.rig.parameters,{});
  s.dispatch(switchPlan(m,group,{targets}));
  const before=JSON.stringify(m);
  assert.throws(()=>s.dispatch(switchPlan(m,{...group,id:'新组'})),/重复分配/);
  assert.throws(()=>switchPlan(m,group,{targets:{Point:'trim'}}),/已有透明度/);
  assert.throws(()=>s.dispatch({op:'param.set',id:'Cuff',value:{min:-1,max:1}}),/非循环/);
  assert.equal(JSON.stringify(m),before);
});
