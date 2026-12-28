// Only supply a trusted, local Spine 4.2 IIFE as the first argument.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {prepareEdit} from './ai-task.mjs';
import {exportFormat} from './interop.mjs';
import {nativeMesh,readMesh,spineMesh} from './interop-reader-refine.mjs';
import {neighbor32} from './interop-spine-tracks.mjs';
import {cuffScene,reweight,retouch} from './test_interop_deform_curve_fixture.mjs';

const core=vm.runInNewContext(fs.readFileSync(process.argv[2],'utf8')+'\nspine;',{console,performance});
const format='spine-4.2';
const {model,data,session}=cuffScene(),source=readMesh(core,data);
const read=m=>readMesh(core,exportFormat(m,format).data);
function counts(reader){
  let frames=0,curves=0;
  for(const a of reader.animations)for(const t of a.timelines)if(t instanceof core.DeformTimeline){
    frames+=t.getFrameCount();
    for(let i=0;i<t.getFrameCount();i++)if(t.curves[i]>=2)curves++;
  }
  return {frames,curves};
}

const times=new Set(Array.from({length:241},(_,i)=>i/240));
for(const row of model.animation.propertyTracks)for(const [t] of row.keys){
  times.add(t);times.add(Math.fround(t));
  if(t>0)times.add(neighbor32(t,-1));
  if(t<1)times.add(neighbor32(t,1));
}

function compare(reference,actual,m,variant){
  const result={...counts(actual),poses:0,vertices:0,maxStudio:0,maxChange:0};
  if(variant==='edit')result.other=0;
  const origin=m.interop[format].origin;
  for(const clip of m.animation.clips)for(const [i,{name}] of data.skins.entries()){
    const link=m.rig.meshLinks?.[i-1],skin=m.rig.skins[link?0:i],label=clip.label;
    const owner=label===m.interop[format].master?m.animation:clip;
    const studio=nativeMesh(m,owner,skin,link?.ownDeform?link.id:null);
    const before=spineMesh(core,reference,label,name,origin),after=spineMesh(core,actual,label,name,origin);
    for(const time of times){
      const expected=studio(time).flat(),a=before(time),b=after(time);
      assert.equal(expected.length,b.length);assert.equal(a.length,b.length);
      result.poses++;result.vertices+=b.length/2;
      for(let j=0;j<b.length;j++){
        const delta=Math.abs(a[j]-b[j]);
        result.maxChange=Math.max(result.maxChange,delta);
        result.maxStudio=Math.max(result.maxStudio,Math.abs(expected[j]-b[j]));
        if(variant==='edit'&&(name!=='special'||label!=='ripple'||Math.floor(j/2)!==2))
          result.other=Math.max(result.other,delta);
      }
    }
  }
  assert.ok(result.maxStudio<.0001,JSON.stringify(result));
  if(variant==='edit')assert.equal(result.other,0);
  if(variant==='weight'||variant==='edit')assert.ok(result.maxChange>1);
  else assert.ok(result.maxChange<.0001);
  return result;
}

const legacy=structuredClone(model);
delete legacy.interop[format].deformCurves;
const flat=read(legacy),first=read(model);
const result={times:times.size,source:counts(source),legacy:compare(source,flat,legacy),direct:compare(source,first,model)};
const detached=cuffScene();
for(const {id} of [...detached.model.rig.meshLinks])detached.session.dispatch({op:'meshLink.detach',id});
result.detached=compare(source,read(detached.model),detached.model);
assert.equal(result.detached.curves,12);
session.dispatch(reweight);
const weighted=read(model);
result.weight=compare(first,weighted,model,'weight');
session.dispatch(prepareEdit(session,retouch).command);
const written=JSON.parse(JSON.stringify(exportFormat(model,format).data));
const file=process.argv[3]?JSON.parse(fs.readFileSync(process.argv[3],'utf8')):written;
assert.deepEqual(file,written);
const edited=readMesh(core,file);
result.edit=compare(weighted,edited,model,'edit');
const packed=data=>data.animations.ripple.attachments.special.sleeve.band.deform.flatMap(k=>k.vertices??[]);
const original=packed(file);
let prior=file,again;
result.maxOffsetDelta=0;
for(let i=0;i<20;i++){
  again=cuffScene(prior);
  prior=JSON.parse(JSON.stringify(exportFormat(again.model,format).data));
  const now=packed(prior);
  assert.equal(now.length,original.length);
  for(const [j,value] of now.entries()){
    assert.equal(Math.fround(value),Math.fround(original[j]));
    result.maxOffsetDelta=Math.max(result.maxOffsetDelta,Math.abs(value-original[j]));
  }
}
result.reopened=compare(edited,readMesh(core,prior),again.model);
assert.deepEqual(result.source,{frames:14,curves:8});
assert.deepEqual(counts(flat),{frames:86,curves:0});
assert.deepEqual(counts(first),counts(source));
assert.deepEqual(counts(weighted),counts(source));
assert.deepEqual(counts(edited),{frames:23,curves:7});
assert.deepEqual(counts(edited),{curves:result.reopened.curves,frames:result.reopened.frames});
console.log(JSON.stringify(result));
