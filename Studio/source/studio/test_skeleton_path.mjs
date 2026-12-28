import assert from 'node:assert/strict';
import {pathGuide} from './skeleton-path.mjs';
import {makeSkeleton} from './skeleton.mjs';
import {documentSession} from './model.mjs';
import {modelingFixture} from './test_modeling_fixture.mjs';

const bone=(id,x,y,angle,length,parent=null)=>({id,x,y,angle,length,parent});
const bones=[bone('left',30,20,41,20),bone('a',9,-8,-10,14,'left'),bone('b',7,0,13,23,'a'),bone('right',-14,17,-33,10),bone('c',5,14,42,7,'right')];
const parameters={u:{min:-200,max:200}},quarter='M50 0 A50 50 0 0 1 0 50',circle=quarter+' A50 50 0 1 1 50 0Z';
const line=pathGuide('M0 0 l40 0',[1,1,0,1,3,7],.001),length=line.length;
for(const s of [-10,0,length/3,length,length+9]){
  const v=line.sample(s);assert.ok(Math.hypot(v.point[0]-3-s/Math.sqrt(2),v.point[1]-7-s/Math.sqrt(2))<1e-8);assert.equal(v.angle,45);
}
const guide=pathGuide(circle,undefined,.001),circ=2*Math.PI*50;
let maxPoint=0,maxAngle=0,checks=0;
const rule={id:'follow',type:'path',path:'guide',positionMode:'percent',spacingMode:'percent',spacing:-13,
  bones:['c','b','a'],drivers:{position:[{parameter:'u',gain:1}]}};
const solver=makeSkeleton({bones,parameters,constraints:[rule]},()=>guide);
for(let u=-126;u<180;u+=3.7){
  const result=solver({u});
  for(const [i,id] of rule.bones.entries()){
    const theta=(u-13*i)*2*Math.PI/100,p=[50*Math.cos(theta),50*Math.sin(theta)],m=result.world.get(id),a=theta+Math.PI/2;
    maxPoint=Math.max(maxPoint,Math.hypot(m[4]-p[0],m[5]-p[1]));
    maxAngle=Math.max(maxAngle,Math.abs(Math.atan2(m[1]*Math.cos(a)-m[0]*Math.sin(a),m[0]*Math.cos(a)+m[1]*Math.sin(a)))*180/Math.PI);checks++;
  }
}
assert.ok(Math.abs(guide.length-circ)<.005&&maxPoint<.002&&maxAngle<.5);
const chain={...rule,rotate:'chain',spacingMode:'proportional',spacing:45};
const spaces=makeSkeleton({bones,parameters,constraints:[chain]},()=>guide)({u:4}).paths.follow.targets;
for(const [i,len] of [7,23].entries())assert.ok(Math.abs(spaces[i+1].distance-spaces[i].distance-guide.length*.45*len/30)<1e-9);
const next=spaces[1].point,first=spaces[0];assert.ok(Math.abs(first.angle-Math.atan2(next[1]-first.point[1],next[0]-first.point[0])*180/Math.PI)<1e-8);
const baseline=makeSkeleton({bones,parameters})( {} ).world,mix=.4;
const blend={...rule,bones:['c'],translateMix:mix,rotate:'none'};
const sampled=makeSkeleton({bones,parameters,constraints:[blend]},()=>guide)({u:0}).world.get('c');
const rest=baseline.get('c');for(let i=0;i<2;i++)assert.ok(Math.abs(sampled[4+i]-(rest[4+i]*(1-mix)+[50,0][i]*mix))<1e-8);
assert.ok(Math.abs(sampled[0]-rest[0])<1e-9&&Math.abs(sampled[1]-rest[1])<1e-9);
const fixed=makeSkeleton({bones,parameters,constraints:[{...rule,spacingMode:'length',spacing:5}]},()=>line)({u:0});
assert.deepEqual(fixed.paths.follow.targets.map(q=>q.distance),[0,12,40]);
const ik={type:'ik',id:'aim',bones:['right'],targetBone:'a'};
assert.equal(makeSkeleton({bones,parameters,constraints:[ik,rule]},()=>guide)({u:18}).ik.aim.changedBy[0].id,rule.id);
const model=modelingFixture();model.rig={parameters,bones,surfaces:[],eyes:[],strands:[],physics:[],occlusion:[]};model.pose={u:0};
model.animation={duration:4,tracks:{}};model.source.svg.push(['path',{id:'guide',d:circle}]);
const s=documentSession(model);s.dispatch({op:'constraint.set',value:rule});
assert.throws(()=>s.dispatch({op:'constraint.set',value:{...rule,path:'none'}}),/稳定 ID/);
assert.throws(()=>s.dispatch({op:'skin.set',value:{id:'recursive',target:'guide',weights:{a:1}}}),/导向/);
assert.throws(()=>pathGuide('M0 0 L2 0 M5 0 L7 3'),/子路径/);assert.throws(()=>pathGuide('M1 1L1 1'),/弧长/);
console.log(JSON.stringify({closedCircleSamples:checks,analyticArcLengthError:Math.abs(circ-guide.length),maxPositionError:maxPoint,maxTangentDegrees:maxAngle,
  openExtrapolationSamples:5,proportionalDistances:spaces.map(q=>q.distance),lengthSpacing:fixed.paths.follow.targets.map(q=>q.distance),translationMix:mix},null,2));
