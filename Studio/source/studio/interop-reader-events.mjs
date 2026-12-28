// Read the original and exported event-only take independently through the pinned SDK.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {motionEventsBetween} from './motion-events.mjs';

const [sdk,source,native,output]=process.argv.slice(2);
const core=vm.runInNewContext(fs.readFileSync(sdk,'utf8')+'\nspine;',{console,performance});
const json=file=>JSON.parse(fs.readFileSync(file,'utf8'));
function official(file){
  const data=new core.SkeletonJson({}).readSkeletonData(json(file)),skeleton=new core.Skeleton(data),clip=data.findAnimation('cloth');
  const events=[];clip.apply(skeleton,-1,clip.duration,false,events,1,core.MixBlend.replace,core.MixDirection.mixIn);
  return events.map(e=>({time:e.time,name:e.data.name,payload:{int:e.intValue,float:e.floatValue,string:e.stringValue,
    ...(e.data.audioPath?{audio:e.data.audioPath,volume:e.volume,balance:e.balance}:{})}}));
}
const ref=official(source),roundTrip=official(output),m=json(native);
m.animation.loop=false;
const received=motionEventsBetween(m,0,m.animation.duration,{includeStart:true}).map(({time,name,payload})=>({time,name,payload}));
assert.deepEqual(roundTrip,ref);assert.deepEqual(received,ref);
console.log(JSON.stringify({sdk:'4.2.22',events:ref.length,officialReaderEqual:true,studioPlaybackEqual:true}));
