// Optional check with a locally installed reader and the authored numerical fixture.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {prepareImport,exportFormat} from './interop.mjs';
import {documentSession,sample} from './model.mjs';
import {propertiesAt} from './property-tracks.mjs';
import {blankProject} from './project-settings.mjs';
import {animatedSkeleton} from './animated-skeleton.mjs';

const bytes=readFileSync(process.argv[2]),input=readFileSync(new URL('./test_interop_physics.json',import.meta.url));
const core=vm.runInNewContext(bytes.toString()+'\nspine;',{console,performance});
const fmt='spine-4.2',source=JSON.parse(input);
const hash=b=>createHash('sha256').update(b).digest('hex');
const result={reader:hash(bytes),fixture:hash(input),supported:!!core.Physics};
const parse=data=>new core.SkeletonJson({}).readSkeletonData(structuredClone(data));
const matrix=['a','b','c','d','worldX','worldY'];
const values=['inertia','strength','damping','massInverse','wind','gravity','mix'];
const hz=60;

function playback(data,name,ticket,step=1/hz,advanceFirst=false){
  const skeleton=new core.Skeleton(data),clip=data.findAnimation(name);
  if(ticket)skeleton.setSkinByName('ticket');
  skeleton.updateWorldTransform(core.Physics.reset);
  return i=>{
    if(i&&advanceFirst)skeleton.update(step);
    clip.apply(skeleton,(i-1)/hz,i/hz,false,[],1,core.MixBlend.setup,core.MixDirection.mixIn);
    if(i&&!advanceFirst)skeleton.update(step);
    skeleton.updateWorldTransform(i?core.Physics.update:core.Physics.reset);
    return skeleton;
  };
}
function peak(a,b,keys){
  return Math.max(...keys.map(k=>Math.abs(a[k]-b[k])));
}

function compare(name,ticket){
  const m=blankProject('飘带',512,512),s=documentSession(m);
  s.dispatch(prepareImport(m,fmt,source,{animation:name}).command);
  const out=exportFormat(m,fmt).data;
  if(ticket)m.rig.outfitStack=[m.rig.outfits[0].id];
  const solve=animatedSkeleton(m);
  const before=playback(parse(source),name,ticket),after=playback(parse(out),name,ticket);
  // Record the unmodified reader clock first. A separate probe keeps its sum above the step edge.
  const late=playback(parse(source),name,ticket,1/hz+1e-12);
  const clocksFirst=playback(parse(source),name,ticket,1/hz,true);
  const both=playback(parse(source),name,ticket,1/hz+1e-12,true);
  let shiftedDelta=0,firstDisagreement=null,clockFirstDelta=0,bothDelta=0;
  let matrices=0,frames=0,posePeak=0,propertyPeak=0,valuesTested=0,rootDelta=0;
  for(let i=0;i<=Math.round(m.animation.duration*hz);i++){
    const a=before(i),b=after(i),time=i/hz;
    const own=solve(sample(m,time),propertiesAt(m,time),{animation:true,time}).world.get('root');
    const error=sk=>Math.hypot(own[4]-sk.bones[0].worldX,own[5]+sk.bones[0].worldY);
    rootDelta=Math.max(rootDelta,error(a));
    if(firstDisagreement==null&&error(a)>1e-5)firstDisagreement=i;
    shiftedDelta=Math.max(shiftedDelta,error(late(i)));
    clockFirstDelta=Math.max(clockFirstDelta,error(clocksFirst(i)));
    bothDelta=Math.max(bothDelta,error(both(i)));
    for(const bone of a.bones){
      posePeak=Math.max(posePeak,peak(bone,b.findBone(bone.data.name),matrix));
      matrices++;
    }
    for(const rule of a.physicsConstraints){
      const target=b.physicsConstraints.find(r=>r.data.name===rule.data.name);
      assert.equal(rule.active,target.active);
      if(!rule.active)continue;
      valuesTested+=values.length;
      propertyPeak=Math.max(propertyPeak,peak(rule,target,values));
    }
    frames++;
  }
  return {name,ticket,frames,matrices,valuesTested,posePeak,propertyPeak,rootDelta,firstDisagreement,shiftedDelta,clockFirstDelta,bothDelta};
}

if(result.supported){
  result.cases=Object.keys(source.animations).flatMap(name=>[false,true].map(ticket=>compare(name,ticket)));
}else{
  const baseline=parse(source);
  result.timelineCounts=baseline.animations.map(clip=>clip.timelines.length);
}
console.log(JSON.stringify(result));
for(const row of result.cases??[]){
  assert.ok(row.posePeak<1e-5&&row.propertyPeak<1e-5);
  if(row.name==='drift')assert.ok(row.bothDelta<1e-5);
}
