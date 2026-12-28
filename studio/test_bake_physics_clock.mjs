import test from 'node:test';
import assert from 'node:assert/strict';
import {blankProject} from './project-settings.mjs';
import {documentSession} from './model.mjs';
import {createInstance,loadModel} from './web-runtime.mjs';
import {boneDeviation} from './pose-bake.mjs';

const chain=['upper','tip'];
const from=.2,to=.8,tolerance=.1;
function fixture(){
  const m=blankProject('原动作交还',180,120);
  m.animation.duration=1;m.animation.loop=false;
  m.rig.bones=[{id:'upper',x:20,y:40,angle:0,length:60},{id:'tip',parent:'upper',x:60,y:0,angle:6,length:50}];
  m.rig.constraints=[{id:'hand',type:'ik',bones:chain,target:[129,45]},
    ...chain.map(bone=>({id:bone+'-lag',type:'physics',bone,frequency:2.9,damping:.55,mass:.45,inertia:.68}))];
  m.animation.propertyTracks=['targetX','targetY'].map((channel,i)=>{
    const v=i?[45,85,45]:[129,95,129];
    return {kind:'constraint',target:'hand',id:channel,channel,keys:v.map((n,j)=>[j/2,n])};
  });
  return documentSession(m);
}

function compare(source,output,inside){
  for(const id of chain){
    const error=boneDeviation(source.bones[id],output.bones[id],id==='upper'?60:50);
    assert.ok(error<=(inside?tolerance:1e-9),id+' 交还偏差 '+error);
  }
}

for(const space of ['world','local'])for(const bones of [chain,['tip']]){
  test('A08 · '+space+' 烘焙 '+bones.length+' 根骨，乱序跳帧和实时交还原物理时钟',()=>{
    const s=fixture();
    const draft=s.preview({op:'batch',commands:[
      {op:'motion-bake',id:'take',bones,space,from,to,fps:30,protectChanges:true,tolerance},
      {op:'motion-layer',id:'layer',clip:'take',start:from,end:to}
    ]});
    const actors=physicsClock=>[s.model,draft.model].map(m=>createInstance(loadModel(m),{physicsClock}));
    const timeline=actors('timeline');
    for(const t of [.85,.5,.2,.43,.81,.17,.7999999,.8,.95,.27,1,.1,.82]){
      const [expected,actual]=timeline.map(actor=>actor.seek(t).modeling);
      compare(expected,actual,t>=from&&t<to);
      assert.deepEqual(actual.bonePhysics,expected.bonePhysics);
    }
    const live=actors('live');
    for(let i=0;i<=120;i++){
      const t=i/120;
      const [expected,actual]=live.map(actor=>actor.update(t-actor.elapsed).modeling);
      assert.deepEqual(actual.bonePhysics,expected.bonePhysics,'连续物理时钟 '+t);
      if(t<from||t>=to)compare(expected,actual,false);
    }
  });
}
