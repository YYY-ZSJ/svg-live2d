// The playback check uses twice the refined solver grid, plus either side of the two reset keys.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {cape} from './example-cape.mjs';
import {documentSession} from './model.mjs';
import {captureTimeline} from './capture-timeline.mjs';
import {boneDeviation} from './pose-bake.mjs';
import {checkHz} from './bake-grid.mjs';

const original=cape(),bones=original.rig.bones.map(b=>b.id),channels=['cloth3'];
const tolerance=.04,options={bones,channels,tolerance,boneTolerance:tolerance,fps:30};
const jumps=[8.01,8.02].flatMap(t=>[t-1e-6,t,t+1e-6]);

function observations(m){
  const times=new Map();
  const frequency=checkHz*2;
  // Interleave independent 240 fps playback passes. Deduplicate the four endpoints.
  for(let phase=0;phase<frequency/240;phase++){
    const from=phase/frequency;
    for(const f of captureTimeline(m,{bones,from,fps:240}))times.set(f.time,f);
  }
  for(const from of jumps)times.set(from,captureTimeline(m,{bones,from,to:from+.001})[0]);
  return times;
}

function compare(ref,space,protectChanges){
  const m=structuredClone(original),s=documentSession(m);
  s.dispatch({op:'motion-bake',id:'cloth',space,protectChanges,...options});
  const clip=m.animation.clips.at(-1);
  s.dispatch({op:'motion-layer',id:'playback',clip:'cloth'});
  const baked=JSON.parse(JSON.stringify(m));
  baked.rig.constraints=[];baked.rig.pendulums=[];
  baked.rig.outfits[0].constraints=[];baked.rig.outfits[0].pendulums=[];
  for(const b of baked.rig.bones)delete b.drivers;
  baked.animation.propertyTracks=[];baked.animation.tracks={};
  documentSession(baked);
  const frames=observations(baked);
  let maxError=0,at=0,worstBone=null,over=0,parameter=0;
  const jumpErrors=[];
  for(const [t,f] of frames){
    const target=ref.get(t);
    let peak=0;
    for(const b of m.rig.bones){
      const error=boneDeviation(f.bones[b.id],target.bones[b.id],b.length);
      peak=Math.max(peak,error);
      if(error>maxError){maxError=error;at=t;worstBone=b.id;}
    }
    parameter=Math.max(parameter,Math.abs(f.pose.cloth3-target.pose.cloth3));
    if(peak>tolerance+1e-8)over++;
    if(jumps.includes(t))jumpErrors.push([t,peak]);
  }
  return {space,protectChanges,observations:frames.size,maxError,worstBone,at,over,parameter,jumpErrors,
    boneKeys:clip.propertyTracks.reduce((n,r)=>n+r.keys.length,0),parameterKeys:clip.tracks.cloth3.length};
}

const source=observations(original),results=[];
for(const space of ['world','local'])for(const protect of [false,true]){
  const row=compare(source,space,protect);
  results.push(row);
  console.log(space,protect,row.observations,row.boneKeys,row.maxError,row.over,row.parameter);
}
if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify({options,checkHz,results},null,2)+'\n');
for(const r of results){
  if(!r.protectChanges)assert.ok(r.over>0);
  else assert.ok(r.over===0&&r.parameter<=tolerance+1e-8,JSON.stringify(r));
}
