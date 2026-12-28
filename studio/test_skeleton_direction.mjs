import test from 'node:test';
import assert from 'node:assert/strict';
import {at} from './geometry.mjs';
import {makeSkeleton,reparentBone} from './skeleton.mjs';
import {inheritedAxes,localDirection} from './skeleton-transform.mjs';
import {documentSession} from './model.mjs';
import {blankProject} from './project-settings.mjs';
import {captureTimeline} from './capture-timeline.mjs';
import {boneDeviation} from './pose-bake.mjs';

const modes=['direction','directionUpright','worldStretch'];
const solve=(bones,constraints=[])=>makeSkeleton({bones,constraints,parameters:{}})({});
const near=(a,b,tol=1e-8)=>assert.ok(Math.abs(a-b)<tol,a+' / '+b);
const root={id:'rack',x:25,y:41,length:20,angle:-48,scaleX:-1.8,scaleY:.53,shear:17};
const mount={id:'pin',parent:'rack',x:5,y:-7,length:31,angle:140,directionOffset:12};
const tip=(m,b)=>at(m,[b.length,0]);

test('定长模式沿变形后的方向追踪，镜像开关只改变朝向，拖动骨端可逆',()=>{
  for(const sign of [-1,1])for(const sx of [-1.4,.8])for(const sy of [-1.1,1.2])for(let i=0;i<=180;i++){
    const parent={...root,scaleX:sign*1.8},a=i*2-180;
    const common={...mount,scaleX:sx,scaleY:sy,angle:a,shear:12};
    const bones=[parent,{...common,id:'A',inherit:'direction'},{...common,id:'B',inherit:'directionUpright'}];
    const {world}=solve(bones),base=world.get(parent.id);
    for(const b of bones.slice(1)){
      const m=world.get(b.id),s=b.inherit==='direction'?sign:1;
      near(m[0]*m[3]-m[1]*m[2],s*sx*sy);
      near(Math.hypot(m[0],m[1]),Math.abs(sx));
      const [x,y]=tip(m,b),axes=inheritedAxes(base,b.inherit);
      const v=localDirection(axes,b,x-m[4],y-m[5]);
      near(v[0],b.length*sx*Math.cos(a*Math.PI/180));
      near(v[1],b.length*sx*Math.sin(a*Math.PI/180));
    }
  }
});

for(const inherit of modes)test(inherit+' · 镜像下改父骨、单骨和带偏心关节的双骨 IK',()=>{
  for(const mirror of [-1,1])for(const scale of [-1,1])for(const bend of [-1,1]){
    const a={...root,scaleX:1.8*mirror},b={...mount,inherit,scaleX:scale};
    const alt={...root,id:'other',x:62,angle:97,scaleX:.7};
    const original=solve([a,b,alt]).world.get(b.id);
    const moved=reparentBone([a,b,alt],b.id,alt.id);
    const actual=solve([a,alt,moved]).world.get(b.id);
    original.forEach((x,k)=>near(x,actual[k]));
    const end={id:'tip',parent:b.id,x:22,y:4,length:16,angle:84};
    for(const chain of [[a,b],[a,b,end]])for(let i=0;i<48;i++){
      const ref=chain.map(item=>item.id===b.id?{...b,angle:i*7.5}:item);
      const last=ref.at(-1),goal=tip(solve(ref).world.get(last.id),last);
      const solved=solve(chain,[{id:'test',type:'ik',bones:chain.slice(1).map(v=>v.id),bend,target:goal}]);
      near(solved.errors.test,0,1e-6);
    }
  }
});

test('变向挂点全链局部与世界烘焙重放，反射翻转和非整数减键容差',()=>{
  for(const inherit of modes)for(const space of ['local','world']){
    const m=blankProject('挂点',256,256),b={...mount,inherit};
    m.rig.bones=[root,b];m.animation.duration=1;
    const keys=[[0,-48],[.6,18],[1,-32]];
    m.animation.propertyTracks=[{id:'swing',kind:'bone',target:root.id,channel:'angle',keys},
      {id:'length',kind:'bone',target:root.id,channel:'scaleX',keys:[[0,-1.8],[.5,-.65],[1,-1.7]]},
      {id:'turn',kind:'bone',target:b.id,channel:'angle',keys:[[0,140],[.5,21],[1,140]]}];
    const bones=m.rig.bones.map(b=>b.id),s=documentSession(m),source=captureTimeline(m,{bones});
    s.dispatch({op:'motion-bake',id:'bake',bones,channels:[],space,tolerance:.02});
    s.dispatch({op:'motion-layer',id:'again',clip:'bake'});
    const actual=captureTimeline(m,{bones});
    for(const [i,frame] of source.entries())for(const item of m.rig.bones)
      near(boneDeviation(frame.bones[item.id],actual[i].bones[item.id],item.length),0,.020001);
  }
});

test('方向继承能区分父级变形投影与真实骨长，零宽时不产生坏矩阵',()=>{
  for(const inherit of modes){
    const child={...mount,inherit};
    const solve=makeSkeleton({bones:[root,child],parameters:{}});
    const projected=scaleX=>solve({},null,null,null,null,{rack:{scaleX}});
    for(const ratio of [-.35,.8,1.4]){
      const exact=makeSkeleton({bones:[{...root,scaleX:root.scaleX*ratio},child],parameters:{}})({}).world.get(child.id);
      projected(ratio).world.get(child.id).forEach((v,i)=>near(v,exact[i]));
    }
    assert.ok(projected(0).world.get(child.id).every(Number.isFinite));
  }
});
