// Optional cross-check using a trusted, local 4.2 reader. No reader is bundled.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {eyebrow,browPath} from './test_interop_outline_fixture.mjs';
import {evaluateFrames} from './capture-timeline.mjs';
import {bindOutline} from './outline-forms.mjs';
import {pathSegments} from './path-data.mjs';
import {exportFormat} from './interop.mjs';

const core=vm.runInNewContext(fs.readFileSync(process.argv[2],'utf8')+'\nspine;', {console,performance});
const source=eyebrow().model,without=structuredClone(source);
delete without.rig.outlines;
const {data,report}=exportFormat(source,'spine-4.2');
const plain=exportFormat(without,'spine-4.2');
assert.deepEqual(data,plain.data);
assert.equal(report.losses.length,1);
assert.equal(plain.report.losses.length,0);
const parsed=new core.SkeletonJson({}).readSkeletonData(JSON.parse(JSON.stringify(data)));
function compare(id){
  const s=eyebrow(),player=new core.Skeleton(parsed),bone=player.findBone('root'),clip=parsed.findAnimation(id);
  s.dispatch({op:'motion-layer',id:'cue',clip:id});
  const grid=Array.from({length:241},(_,i)=>({time:i/240}));
  const draw=bindOutline(browPath,s.model.rig.outlines),rest=pathSegments(browPath)[1].c1[1];
  let worldError=0,missingHandle=0;
  for(const {time,pose,skeleton} of evaluateFrames(s.model,grid,{bones:['root']})){
    player.setToSetupPose();
    clip.apply(player,-1,time,false,[],1,core.MixBlend.replace,core.MixDirection.mixIn);
    player.updateWorldTransform(core.Physics?.update);
    const actual=[bone.a,-bone.c,-bone.b,bone.d,bone.worldX,-bone.worldY];
    const native=skeleton.world.get('root');
    worldError=Math.max(worldError,...actual.map((v,i)=>Math.abs(v-native[i])));
    missingHandle=Math.max(missingHandle,Math.abs(pathSegments(draw(pose))[1].c1[1]-rest));
  }
  assert.ok(worldError<1e-6,String(worldError));
  assert.equal(missingHandle,id==='lift'?8:0);
  return {id,samples:grid.length,worldError,missingHandle};
}
console.log(JSON.stringify({first:compare('lift'),second:compare('away')}));
