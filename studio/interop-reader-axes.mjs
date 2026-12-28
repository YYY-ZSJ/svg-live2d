// Optional: numeric checks against both generations of the 4.2 reader.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {readBones,writeBones} from './interop-spine-bones.mjs';
import {makeSkeleton} from './skeleton.mjs';

const core=vm.runInNewContext(fs.readFileSync(process.argv[2],'utf8')+'\nspine;',{console,performance});
const modes=['normal','onlyTranslation','noScale','noScaleOrReflection','noRotationOrReflection'];
const summary=Object.fromEntries(modes.map(k=>[k,{samples:0,max:0}]));

function check(file,world){
  const reader=new core.SkeletonJson({}),actor=new core.Skeleton(reader.readSkeletonData(structuredClone(file)));
  actor.updateWorldTransform(core.Physics?.update);
  for(const [j,b] of actor.bones.slice(1).entries()){
    const expected=[b.a,-b.c,-b.b,b.d,b.worldX,-b.worldY],v=world.get(b.data.name);
    const diff=Math.max(...v.map((p,n)=>Math.abs(p-expected[n])));
    const r=summary[modes[j]];
    r.samples++;r.max=Math.max(r.max,diff);
    assert.ok(r.max<.0001,modes[j]+' '+diff);
  }
}

for(const sx of [-1,1])for(const sy of [-1,1])for(const shearX of [0,11,-65])for(let i=0;i<=20;i++){
  const root={name:'root',rotation:i*17-180,scaleX:sx*(.32+1.8*i/20),scaleY:sy*.75,shearY:15-i*1.7};
  const children=modes.map((mode,j)=>({name:'a'+j,parent:'root',inherit:mode,transform:mode,
    rotation:32-i*9,shearX,shearY:16,x:31,y:17,scaleX:i%2?-.9:1.4,scaleY:i%3?1.9:-.4}));
  const src={skeleton:{spine:'4.2.22'},bones:[root,...children]};
  const losses=[],{byBone,zero,axes}=readBones(src,[0,0],losses,[]);
  const rig={bones:[...byBone.values()]},bones=writeBones(rig,{zero,axes},[0,0],losses);
  assert.deepEqual(losses,[]);
  const {world}=makeSkeleton(rig)({});
  check(src,world);check({...src,bones},world);
}
console.log(JSON.stringify(summary));
