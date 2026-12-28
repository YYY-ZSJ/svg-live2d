import assert from 'node:assert/strict';
import test from 'node:test';
import {documentSession} from './model.mjs';
import {riverDragon} from './example-river.mjs';
import {guideKey,guideFromPath,guideCommand} from './guide-edit.mjs';
import {createInstance,loadModel} from './web-runtime.mjs';
import {guidePath,pathGuide} from './skeleton-path.mjs';
import {at} from './geometry.mjs';
import {topologyId} from './deform-track.mjs';

test('S02 · 481 个姿态，八片尾甲沿三次加权导向逐段伸长，末端保持贴合',()=>{
  const m=riverDragon();documentSession(m);
  const actor=createInstance(loadModel(m)),prior=[],lengths=[];
  let seam=0,turn=0;
  const chain=m.rig.constraints[0].bones;
  for(let i=0;i<=480;i++){
    const {bones,paths}=actor.update(i?1/120:0).modeling;
    const {points,length}=paths.swim;
    lengths.push(length);
    for(const [k,id] of chain.entries()){
      const matrix=bones[id],tip=at(matrix,[26,0]);
      const end=k<chain.length-1?bones[chain[k+1]].slice(4):points.at(-1);
      if(k===chain.length-1)assert.deepEqual(tip,actor.attachment('tail').point);
      seam=Math.max(seam,Math.hypot(tip[0]-end[0],tip[1]-end[1]));
      const angle=Math.atan2(matrix[1],matrix[0])*180/Math.PI;
      if(i)turn=Math.max(turn,Math.abs(angle-prior[k]));
      prior[k]=angle;
    }
  }
  actor.dispose();
  const min=Math.min(...lengths),max=Math.max(...lengths);
  assert.ok(max-min>35&&seam<1e-9&&turn<1);
  console.log({min,max,seam,turn});
});

test('S02 · 拖动多骨控制柄的屏幕位移只写一个键，改同拓扑静止路径后主轴和片段保持可用',()=>{
  const m=riverDragon(),s=documentSession(m),c=m.rig.constraints[0];
  const frame=()=>{const a=createInstance(loadModel(m));const f=a.update(.5).modeling;a.dispose();return f;};
  const initial=frame();
  s.dispatch(guideKey(m,c,initial,.5,3,[2,15]));
  const point=frame().paths.swim.points[3],start=initial.paths.swim.points[3];
  assert.ok(Math.hypot(point[0]-start[0]-2,point[1]-start[1]-15)<1e-8);
  const row=m.animation.propertyTracks.at(-1);
  assert.equal(row.keys.length,6);
  s.dispatch({op:'motion-clip',id:'draft',duration:4,propertyTracks:[row]});
  const v=structuredClone(c);v.guide.vertices[3][0]+=8;
  s.dispatch(guideCommand(m,v));
  const topology=topologyId({target:'swim',mesh:v.guide});
  for(const owner of [m.animation,m.animation.clips[0]])assert.equal(owner.propertyTracks.at(-1).topology,topology);
  v.guide.vertices.push([0,0],[1,2],[2,1]);
  assert.throws(()=>guideCommand(m,v),/数量/);
  for(let i=0;i<3;i++)s.dispatch({op:'undo'});
  assert.deepEqual(frame().paths.swim,initial.paths.swim);
});

test('S02 · 线段、二次、椭圆与三次曲线转为独立控制点，继承 SVG 多层变换',()=>{
  const m=riverDragon();
  const d='M0 0 L4 3 Q6 6 8 4 C11 1 15 7 16 0 A12 7 32 0 1 31 15Z';
  const node=['path',{id:'line',transform:'translate(3 4)',d}];
  m.source.svg.push(['g',{transform:'scale(2 1.5)'},node]);
  const guide=guideFromPath(m,node);
  assert.deepEqual(guide.vertices[0],[6,6]);
  const a=pathGuide(d,[2,0,0,1.5,6,6],.0001),b=pathGuide(guidePath(guide),undefined,.0001);
  assert.ok(guide.closed&&Math.abs(a.length-b.length)<.002);
  for(let i=0;i<=200;i++){
    const p=a.sample(a.length*i/200).point,q=b.sample(b.length*i/200).point;
    assert.ok(Math.hypot(p[0]-q[0],p[1]-q[1])<.002);
  }
});
