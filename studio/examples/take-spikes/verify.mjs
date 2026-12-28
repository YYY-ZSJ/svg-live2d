import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {documentSession} from '../../model.mjs';
import {sampleAuthoredMotion} from '../../motion-runtime.mjs';
import {neighbor64} from '../../bake-grid.mjs';

const read=name=>JSON.parse(readFileSync(name+'.json','utf8'));
const reverse=process.argv.includes('--reverse'),prefix=reverse?'back-':'';
const frames=read('capture'),base=read(reverse?'back':'base');
const session=documentSession(read(prefix+'fixed')),fixed=session.model;
const restored=read(prefix+'restored'),{animation}=read(reverse?'back.motion':'share.motion');
const clock=t=>reverse?base.animation.duration-t:t;
const time=i=>clock(frames[i].time-frames[0].time);
// 从已知合成试件独立找错帧，避免把筛查结果当作答案。
const bad=frames.findIndex(({pose:p})=>p.blinkL===0&&p.blinkR===1);
assert.ok(bad>0&&bad+1<frames.length);
const step=reverse?-1:1,from=time(bad-step),at=time(bad),to=time(bad+step);
const tracks=base.animation.clips[0].tracks,ids=Object.keys(tracks);
assert.deepEqual(fixed.animation.clips[0],base.animation.clips[0]);
assert.deepEqual(fixed.animation.layers[0],base.animation.layers[0]);
assert.deepEqual(fixed.rig,base.rig);
assert.deepEqual(fixed.source,base.source);
for(const id of ids){
  assert.ok(tracks[id].every(k=>k[2]==='linear'));
  const keys=reverse?[...tracks[id]].reverse().map(([t,v,c])=>[clock(t),v,c]):tracks[id];
  assert.deepEqual(animation.tracks[id],id==='blinkL'?keys.filter(([t])=>t!==at):keys);
}
for(const key of ['duration','loop','tracks'])assert.deepEqual(restored.animation[key],animation[key]);

let instants=0,sourceError=0,replayError=0;
const changed=[];
function inspect(t,frame){
  const a=sampleAuthoredMotion(base,t),b=sampleAuthoredMotion(fixed,t),c=sampleAuthoredMotion(restored,t);
  for(const id of ids){
    if(frame){
      sourceError=Math.max(sourceError,Math.abs(frame.pose[id]-a[id]));
      if(a[id]!==b[id])changed.push([t,id,a[id],b[id]]);
    }
    if(id!=='blinkL'||t<=from||t>=to)assert.equal(a[id],b[id]);
    replayError=Math.max(replayError,Math.abs(b[id]-c[id]));
  }
  instants++;
}
for(let i=0;i<frames.length;i++){
  const t=time(i);
  inspect(t,frames[i]);
  if(i)inspect((time(i-1)+t)/2);
  if(reverse||t===from||t===to){
    if(t>0)inspect(neighbor64(t,-1));
    if(t<animation.duration)inspect(neighbor64(t,1));
  }
}
assert.deepEqual(changed,[[at,'blinkL',0,1]]);
assert.ok(sourceError<=1e-12&&replayError<=1e-12);
session.dispatch({op:'undo'});
assert.deepEqual(session.model.animation,base.animation);
session.dispatch({op:'redo'});
assert.deepEqual(session.model.animation,read(prefix+'fixed').animation);
console.log(JSON.stringify({changed,from,to,instants,channels:ids.length,sourceError,replayError,undoRedo:true}));
