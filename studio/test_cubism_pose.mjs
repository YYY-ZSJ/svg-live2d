import assert from 'node:assert/strict';
import test from 'node:test';
import {blankProject} from './project-settings.mjs';
import {documentSession} from './model.mjs';
import {prepareImport,exportFormat} from './interop.mjs';
import {collectCubism,readExchangeZip} from './cubism-files.mjs';
import {exportAssets} from './cubism-assets.mjs';
import {sampleTrack} from './value-curve.mjs';

const pose={Version:3,Type:'Live2D Pose',FadeInTime:.4,Groups:[
  [{Id:'A',Link:['Cuff']},{Id:'B',Link:[]},{Id:'C',Link:[]}],
  [{Id:'EyeA',Link:[]},{Id:'EyeB',Link:[]}]
]};
const part=(Id,Segments)=>({Target:'PartOpacity',Id,Segments});
const motion={Version:3,Meta:{Duration:4,FadeInTime:0,FadeOutTime:0},Curves:[
  part('A',[0,1,2,1,0,2,3.8,1]),part('B',[0,0,2,1,1,2,1.2,0]),part('C',[0,0,2,1.2,1,2,3.8,0])
]};
const parts={A:'palm',Cuff:'cuff',B:'fist',C:'point'};
const options={parts,map:{A:'张手',Cuff:'装饰'}};
function start(){
  const m=blankProject('袖口',100,80);
  for(const id of Object.values(parts))m.source.svg.push(['rect',{id,x:'2',y:'4',width:'72',height:'11'}]);
  return documentSession(m);
}
async function collection(){
  const manifest={Version:3,FileReferences:{Pose:'parts.pose3.json',Motions:{Sign:[{File:'hands.motion3.json'}]}}};
  return collectCubism(manifest,path=>JSON.stringify(path.startsWith('parts')?pose:motion));
}

test('X03 · pose3 and a motion in one command, mapped part and link, 1921 samples, undo and roundtrip',async()=>{
  const s=start(),m=s.model,source=structuredClone(m);
  const {command,report}=prepareImport(m,'cubism-model3',await collection(),options);
  assert.deepEqual(report.pose.unbound,['EyeA','EyeB']);
  assert.deepEqual(report.clips[0].switches,['pose_1']);
  s.preview(command);assert.deepEqual(m,source);
  s.dispatch(command);
  assert.equal(m.rig.composites.length,4);
  assert.equal(m.rig.partSwitches.length,2);
  const tracks=m.animation.clips[0].tracks;
  for(let i=0;i<=1920;i++){
    const t=i/480,at=name=>sampleTrack(tracks[name],t);
    const a=t<1?1:t<1.2?1-(t-1)/.4:t<1.6?.5*(1-(t-1.2)/.4):t<3.8?0:(t-3.8)/.4;
    assert.ok(Math.abs(at('张手')-a)<1e-9);
    assert.equal(at('张手'),at('装饰'));
    assert.ok(Math.abs(at('张手')+at('B')+at('C')-1)<1e-9);
  }
  assert.deepEqual(exportFormat(m,'cubism-motion3').data.Curves,motion.Curves);
  assert.deepEqual(exportFormat(m,'cubism-pose3').data,pose);
  s.dispatch({op:'undo'});assert.deepEqual(m.rig,source.rig);assert.deepEqual(m.animation,source.animation);
  s.dispatch({op:'redo'});
  s.dispatch({op:'param.rename',map:{张手:'开掌',装饰:'花边'}});
  assert.deepEqual(exportFormat(m,'cubism-pose3').data,pose);
  assert.deepEqual(exportFormat(m,'cubism-motion3').data.Curves,motion.Curves);
  const copy=documentSession(JSON.parse(JSON.stringify(m)));
  copy.dispatch({op:'motion-key',clip:m.animation.clips[0].id,name:'花边',time:1.25,value:.73});
  const edited=exportFormat(copy.model,'cubism-motion3');
  assert.match(edited.report.losses.join(' '),/当前透明度曲线/);
  assert.ok(edited.data.Curves.find(r=>r.Id==='Cuff').Segments.includes(.73));
});

test('X03 · pose ZIP preserves Studio group IDs, separate durations and native mapping',async()=>{
  const s=start(),m=s.model;
  s.dispatch(prepareImport(m,'cubism-model3',await collection(),options).command);
  s.dispatch({op:'partSwitch.set',value:{...m.rig.partSwitches[1],fade:0}});
  const out=await exportAssets(m);
  assert.equal(out.report.pose.groups,2);assert.equal(out.report.pose.losses.length,1);
  const zip=await readExchangeZip(out.file),next=start();
  const incoming=prepareImport(next.model,'cubism-model3',zip,{parts});
  assert.deepEqual(incoming.report.losses,[]);
  next.dispatch(incoming.command);
  assert.deepEqual(next.model.rig.partSwitches,m.rig.partSwitches);
  assert.deepEqual(next.model.animation.clips[0].tracks,m.animation.clips[0].tracks);
  assert.deepEqual(next.model.rig.composites,m.rig.composites);
  assert.deepEqual(exportFormat(next.model,'cubism-motion3').data.Curves,motion.Curves);
});

test('X03 · ambiguous or independently animated links retain their curves and failed bindings leave no partial changes',()=>{
  const s=start(),m=s.model;
  for(const data of [null,{Groups:[]},{...pose,Version:2},{...pose,FadeInTime:-1},
    {...pose,Groups:[[{Id:'A',Link:['B']},{Id:'B'}]]}]){
    assert.throws(()=>prepareImport(m,'cubism-pose3',data,options));
  }
  assert.throws(()=>prepareImport(m,'cubism-pose3',pose,{parts:{A:'palm',B:'palm'}}),/重复/);
  assert.throws(()=>prepareImport(m,'cubism-pose3',pose,{parts:{A:'wrong'}}),/不存在/);
  assert.deepEqual(m.rig.parameters,{});
  s.dispatch(prepareImport(m,'cubism-pose3',pose,options).command);
  const copy=JSON.stringify(m);
  assert.throws(()=>prepareImport(m,'cubism-pose3',pose,options),/重复分配/);
  assert.equal(JSON.stringify(m),copy);
  for(const curves of [[part('A',[0,1]),part('B',[0,1])],[part('B',[0,0,0,1,.5])],
    [...motion.Curves,part('Cuff',[0,1])]]){
    const {command,report}=prepareImport(m,'cubism-motion3',{...motion,Curves:curves});
    assert.deepEqual(report.switches,[]);
    assert.match(report.losses.join(','),/保留原部件曲线/);
    const proposed=s.preview(command).model;
    assert.deepEqual(exportFormat(proposed,'cubism-motion3').data.Curves,curves);
  }
  const {command,report}=prepareImport(m,'cubism-motion3',motion,{poseKeys:false});
  assert.deepEqual(report.switches,[]);
  assert.equal(command.commands[0].tracks.张手[0][2],'step');
});

test('X03 · one damaged pose asset does not prevent importing another mapped motion in the same package',async()=>{
  const raw=await collection(),m=start();
  raw.assets.find(e=>e.role==='pose').data={Groups:[[null,{Id:'B'}]]};
  const motionFile=raw.assets.find(e=>e.role==='motion');
  motionFile.data.Curves.push({Target:'Parameter',Id:'roll',Segments:[0,0,0,1,.5]});
  m.dispatch({op:'param.set',id:'roll',value:{min:-1,max:1}});
  const {command,report}=prepareImport(m.model,'cubism-model3',raw);
  assert.match(report.losses.join(' '),/parts.pose3/);
  m.dispatch(command);
  assert.deepEqual(Object.keys(m.model.rig.parameters),['roll']);
  assert.deepEqual(Object.keys(m.model.animation.clips[0].tracks),['roll']);
});
