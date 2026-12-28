import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {indexTree} from './model.mjs';
import {applyDataChange} from './change-data.mjs';
import {planModeling} from './modeling-commands.mjs';
import {bindSharedEdges,placeSharedEdges} from './skin-shared-edge.mjs';
import {seamFixture,seamRule} from './test_modeling_seam_fixture.mjs';
import {at,invert} from './geometry.mjs';

const m=seamFixture(),idx=indexTree(m.source.svg),plan=c=>planModeling(m,idx,c),put=rule=>plan({op:'seam.set',value:rule});
const edits=put(seamRule);edits.forEach(d=>applyDataChange(m,d,'after'));
assert.throws(()=>put({...seamRule,targetEdge:[0,1,2,3,4,5]}),/相同数量/);
assert.throws(()=>put({...seamRule,targetEdge:[0,1,2,3,4,6,5]}),/相邻/);
assert.throws(()=>put({...seamRule,targetEdge:[6,5,4,3,2,1,0]}),/静止位置/);
assert.throws(()=>plan({op:'skin.topology',id:'cut-bodice',action:'splitEdge',edge:[14,15]}),/拓扑细分/);
assert.throws(()=>put({...seamRule,id:'reverse',target:seamRule.source,source:seamRule.target,targetEdge:seamRule.sourceEdge,sourceEdge:seamRule.targetEdge}),/循环/);
const src={id:'bodice',root:[1,0,0,1,75,53],skin:m.rig.skins[0]},dst={id:'skirt',root:[1,0,0,1,87,47],skin:m.rig.skins[1]};
bindSharedEdges(m.rig,new Map([[src.id,src],[dst.id,dst]]));let max=0,free=0,before=0;
for(let n=0;n<=60;n++){
  const t=Math.sin(2*Math.PI*n/60),sourceScreen=[1.25,.12*t,.24,1.8,30,20+t],destinationScreen=[.72,-.15*t,.19,1.05,65*t,47];
  const donor=src.skin.mesh.vertices.map(([x,y])=>at(sourceScreen,[x+t*Math.sin(.11*y),y+t*Math.cos(.07*x)*5]));
  const current=dst.skin.mesh.vertices.map(([x,y])=>[x+.01*t*y,y-.3*t*x]),report={};
  const moved=placeSharedEdges(current,dst.sharedEdges,new Map([[src,donor]]),destinationScreen,report);
  for(let j=1;j<7;j++)for(let s=0;s<=10;s++){
    const u=s/10,lerp=(a,b)=>a.map((k,i)=>k*(1-u)+b[i]*u);
    const own=at(destinationScreen,lerp(moved[j-1],moved[j])),desired=lerp(donor[14+j-1],donor[14+j]);
    max=Math.max(max,Math.hypot(own[0]-desired[0],own[1]-desired[1]));
  }
  for(const i of [21,22,23,24,25,26,27])free=Math.max(free,Math.hypot(moved[i][0]-current[i][0],moved[i][1]-current[i][1]));
  const fixed=at(invert(destinationScreen),donor[17]);assert.ok(Math.hypot(fixed[0]-moved[3][0],fixed[1]-moved[3][1])<1e-9);before=Math.max(before,report.waist.initialGapPx);
}
assert.ok(max<1e-9&&free===0&&before>10);const data={poses:61,edgeSamples:61*6*11,maximumScreenGap:max,freeHemMotionError:free,beforeMaxPx:before};
if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify(data,null,2)+'\n');console.log(data);
