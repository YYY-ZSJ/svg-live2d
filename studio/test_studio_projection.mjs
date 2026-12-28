import test from 'node:test';
import assert from 'node:assert/strict';
import {flipArm} from './test_projection_scene.mjs';
import {documentSession} from './model.mjs';
import {createInstance,loadModel} from './web-runtime.mjs';
import {captureTimeline} from './capture-timeline.mjs';
import {projectedRelative} from './skin-projection.mjs';
import {mul,unit} from './geometry.mjs';

const error=(actual,want)=>Math.max(...actual.map((n,i)=>Math.abs(n-want[i])));
const det=m=>m[0]*m[3]-m[1]*m[2];

test('S01 · 翻面经过零，两段 IK 的求解坐标可逆，直接缩放仍拒绝奇异值',()=>{
  const m=flipArm(),s=documentSession(m);
  s.dispatch({op:'constraint.set',value:{id:'aim',type:'ik',bones:['upper','lower'],target:[95,70],mix:1}});
  const a=createInstance(loadModel(m));
  for(const [dt,sign] of [[0,1],[.75,0],[.75,-1],[.75,0],[.5,1]]){
    const {bones,solvedBones,ik}=a.update(dt).modeling;
    for(const name of ['upper','lower']){
      assert.ok(Math.abs(det(solvedBones[name])-1)<1e-9);
      const d=det(bones[name]);
      assert.equal(Math.abs(d)<1e-9?0:Math.sign(d),sign);
    }
    assert.ok(ik.aim.final.error<1e-6);
  }
  a.dispose();
  const value={kind:'bone',target:'axis',channel:'scaleX',keys:[[0,1],[1,0]]};
  assert.throws(()=>s.dispatch({op:'property-set',id:'side',value}),/奇异/);
  assert.throws(()=>s.dispatch({op:'property-key',id:'tilt',time:.5,value:Infinity}),/有限|无效/);
  assert.equal(m.animation.propertyTracks[0].kind,'projection');
});

test('S01 · 任意方向压平的 SVG 祖先保留子物体的线内相对变换',()=>{
  const p=[2,-3,4,-6,8,-11],m=mul(p,[.1,2,.4,5,-9,10]);
  assert.ok(error(projectedRelative(p,p),unit)<1e-12);
  assert.ok(error(mul(p,projectedRelative(p,m)),m)<1e-12);
  assert.deepEqual(projectedRelative([0,0,0,0,1,0],m),unit);
});

for(const live of [false,true])test('A08 · '+(live?'SDK':'主轴')+' 录制和烘焙分开保留可逆矩阵和投影，再叠回原轨逐帧一致',()=>{
  const m=flipArm(),s=documentSession(m),a=createInstance(loadModel(m));
  const bones=m.rig.bones.map(b=>b.id),fps=32,poses=[];
  a.record(true,{bones:true});
  for(let i=0;i<=fps*3;i++)poses.push(a.update(i?1/fps:0).modeling.bones);
  const frames=live?a.record(false):captureTimeline(m,{bones,fps});
  a.dispose();
  assert.equal(frames[24].projection.axis.scaleX,0);
  assert.equal(det(frames[24].bones.axis),1);
  const id='replay';
  s.dispatch({op:'motion-bake',id,bones,frames,tolerance:0});
  const take=m.animation.clips[0];
  assert.equal(take.propertyTracks.filter(r=>r.kind==='projection').length,2);
  for(const reset of [false,true]){
    if(reset){m.animation.propertyTracks=[];m.animation.tracks={};}
    const b=createInstance(loadModel(m));
    b.play(0,id);
    for(let i=0;i<poses.length-1;i++){
      const current=b.update(i?1/fps:0).modeling.bones;
      for(const bone of bones)assert.ok(error(current[bone],poses[i][bone])<1e-8,bone+' '+i);
    }
    b.dispose();
  }
});
