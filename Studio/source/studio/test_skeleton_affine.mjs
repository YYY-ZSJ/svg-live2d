import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {automaticWeights,makeSkeleton,reparentBone} from './skeleton.mjs';
import {documentSession} from './model.mjs';
import {modelingFixture} from './test_modeling_fixture.mjs';
import {pathGuide} from './skeleton-path.mjs';

// Independent coordinate reference: apply scale, shear and rotation to points in sequence.
const r=a=>a*Math.PI/180;
const turn=([x,y],a)=>[Math.cos(r(a))*x-Math.sin(r(a))*y,Math.sin(r(a))*x+Math.cos(r(a))*y];
const sum=(a,b)=>a.map((v,i)=>v+b[i]);
const local=(b,[x,y])=>turn([(b.scaleX??1)*x+(b.scaleY??1)*y*Math.tan(r(b.shear??0)),(b.scaleY??1)*y],b.angle);
const point=(m,[x,y])=>[m[4]+m[0]*x+m[2]*y,m[5]+m[1]*x+m[3]*y];
const gap=(a,b)=>Math.max(...a.map((v,i)=>Math.abs(v-b[i])));
const peak=(a,b,e=1e-8)=>{const v=gap(a,b);assert.ok(v<e,`${a} / ${b} = ${v}`);return v;};
const bone=(id,x,y,angle,extra={})=>({id,x,y,angle,length:14,...extra});
const p=bone('mount',60,42,23,{scaleX:-1.8,scaleY:.72,shear:21});
const c=bone('arm',8,-4,29,{parent:p.id,scaleX:.9,scaleY:1.4,shear:-12});
const tip=bone('end',16,3,-47,{parent:c.id,scaleX:-1.2,scaleY:.8,shear:16});
const roots=[p,c,tip],parameters={q:{min:-1,max:1}},modes=['normal','translation','orthogonal','rotation','stretch'];
const run=(bones,constraints=[],pose={},guide)=>makeSkeleton({bones,constraints,parameters},guide)(pose);
const metrics={fkSamples:0,maxFK:0,singleIK:0,doubleIK:0,reparentModes:0,reparentMax:0};

for(const inherit of modes){
  for(let i=0;i<=20;i++){
    const q=i/10-1,b={...p,angle:p.angle+q*31,scaleX:p.scaleX+q*.5,scaleY:p.scaleY-q*.2,shear:p.shear+q*11};
    const mount={...p,drivers:Object.fromEntries(Object.entries({angle:31,scaleX:.5,scaleY:-.2,shear:11}).map(([k,gain])=>[k,[{parameter:'q',gain}]]))};
    const base=sum([b.x,b.y],local(b,[c.x,c.y])),k=Math.tan(r(b.shear));
    const basis=([x,y])=>{
      switch(inherit){
        case 'normal':return local(b,[x,y]);
        case 'translation':return [x,y];
        case 'orthogonal':return turn([-x,y],b.angle);
        case 'rotation':return turn([x,y],b.angle);
        case 'stretch':return [-b.scaleX*x-b.scaleY*k*y,b.scaleY*y];
      }
    };
    const expected=v=>sum(base,basis(local(c,v))),world=run([mount,{...c,inherit},tip],[],{q}).world;
    for(const v of [[0,0],[14,0],[2,7],[-2,-9]]){
      metrics.maxFK=Math.max(metrics.maxFK,peak(point(world.get(c.id),v),expected(v)),
        peak(point(world.get(tip.id),v),expected(sum([tip.x,tip.y],local(tip,v)))));metrics.fkSamples+=2;
    }
  }
  const chain=[p,{...c,inherit},tip];
  const target=point(run(chain.map(b=>b.id===c.id?{...b,angle:77}:b)).world.get(c.id),[c.length,0]);
  const ik=run(chain,[{type:'ik',id:'aim',bones:[c.id],target}]);metrics.singleIK=Math.max(metrics.singleIK,peak(ik.ik.aim.final.tip,target));
  const ancestor=bone('new',33,72,-71,{scaleX:2,scaleY:-1.3,shear:-23}),original=[...chain,ancestor],before=run(original).world;
  const next=reparentBone(original,c.id,ancestor.id,true),after=run(original.map(b=>b.id===c.id?next:b)).world;
  for(const id of [c.id,tip.id])metrics.reparentMax=Math.max(metrics.reparentMax,peak(before.get(id),after.get(id)));metrics.reparentModes++;
}

for(const bend of [-1,1])for(const s of [-1,1]){
  const arm={...c,shear:0,scaleX:s*1.25,scaleY:1.25,inherit:'stretch'};
  const hand={...tip,angle:bend*41,scaleX:-1.15,inherit:'normal'};
  const target=point(run([p,{...arm,angle:arm.angle+40},hand]).world.get(tip.id),[tip.length,0]);
  const result=run([p,arm,hand],[{id:'reach',type:'ik',bones:[c.id,tip.id],bend,target}]);
  metrics.doubleIK=Math.max(metrics.doubleIK,peak(target,result.ik.reach.final.tip));
}
const guide=pathGuide('M0 30 L90 85'),guideAngle=Math.atan2(55,90)*180/Math.PI;
const angle=m=>Math.atan2(m[1],m[0])*180/Math.PI,wrap=a=>(a%360+540)%360-180;
for(const inherit of modes)for(const mix of [.35,1]){
  const bones=[p,{...c,scaleX:-1.8,inherit},tip],prior=run(bones).world.get(c.id);
  const path={id:'guide',type:'path',path:'source',bones:[c.id],position:30,rotateMix:mix,translateMix:mix};
  const traced=run(bones,[path],{},()=>guide).world.get(c.id);
  peak([wrap(angle(traced)-angle(prior))],[wrap(guideAngle-angle(prior))*mix]);
  const source=bone('source',19,38,-81,{scaleX:-1.3});
  const tracked=run([...bones,source],[{id:'copy',type:'copy',from:'source',bone:c.id,space:'world',channels:['x','y','angle'],mix}]).world;
  peak([wrap(angle(tracked.get(c.id))-angle(prior))],[wrap(angle(tracked.get('source'))-angle(prior))*mix]);
  peak(tracked.get(c.id).slice(4),sum(prior.slice(4),[mix*(19-prior[4]),mix*(38-prior[5])]));
}

const m=modelingFixture();m.rig.bones=roots;m.rig.constraints=[];m.rig.skins=[];m.rig.forms=[];
const session=documentSession(m),set=value=>session.dispatch({op:'skeleton.set',value}),rev=m.revision;
assert.throws(()=>set({...p,scaleX:0}),/奇异/);
assert.throws(()=>set({...p,scaleY:1e-15}),/过小|奇异/);
assert.throws(()=>set({...p,shear:90}),/奇异/);
assert.throws(()=>set({...p,inherit:'guess'}),/继承/);
assert.throws(()=>set({...p,drivers:{scaleX:[{parameter:'turn',gain:.2}]}}),/奇异/);
const aim={id:'reach',type:'ik',bones:[c.id,tip.id],target:[45,80]};
assert.throws(()=>session.dispatch({op:'batch',commands:[
  {op:'skeleton.set',value:{...tip,inherit:'translation'}},{op:'constraint.set',value:aim}
]}),/双骨 IK 需要次骨/);
assert.equal(m.revision,rev);
session.dispatch({op:'constraint.set',value:aim});
assert.ok(Number.isFinite(makeSkeleton(m.rig)({}).errors.reach));
const weights=automaticWeights([p,c],[point(run([p,c]).world.get(c.id),[c.length*.6,0])]);assert.deepEqual(weights,[{arm:1}]);
const old={p:[1,0,0,1,5,8],c:[.8660254037844387,.49999999999999994,-.49999999999999994,.8660254037844387,12,11]};
const revised=run([bone('p',5,8,0,{scaleX:-2,scaleY:.5,shear:18}),bone('c',7,3,30,{parent:'p'})]).world;
metrics.baseline={ignoredParentMatrix:old.p,beforeChildOrigin:old.c.slice(4),correctedChildOrigin:revised.get('c').slice(4)};
metrics.pathAndWorldCopySamples=modes.length*2;metrics.rejectedInvalidCases=6;
const json=JSON.stringify(metrics,null,2);
if(process.argv[2])writeFileSync(process.argv[2],json+'\n','utf8');
console.log(json);
