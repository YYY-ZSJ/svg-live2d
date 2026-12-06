import test from 'node:test';
import assert from 'node:assert/strict';
import {documentSession} from './model.mjs';
import {makeSkeleton} from './skeleton.mjs';
import {modelingFixture} from './test_modeling_fixture.mjs';
import {at,invert} from './geometry.mjs';
import {layoutGeometry} from './vector-layout-geometry.mjs';
import {sourceFingerprint} from './source-identity.mjs';
import {regionFrame,boxInFrame} from './skin-regions.mjs';

function setup(){
  const m=modelingFixture();
  m.source.svg.push(['g',{id:'paired',transform:'translate(130 90) scale(-1 .8)'},['path',{id:'details',d:'M0 0h112v32H0z'}]]);
  m.rig.bones.push({id:'outside',x:0,y:0,length:20,angle:0});
  return documentSession(m);
}
const cmd={op:'skin.bindRegions',id:'pair',target:'paired',fixedBone:'outside',note:'在共同源组上分别核对两处局部',
  regions:[{bone:'upper',box:[22,92,45,108],margin:5},{bone:'lower',box:[90,95,110,112],margin:4}]};

test('two rest-space ranges produce editable independent weights in a reflected nested SVG',()=>{
  const s=setup(),original=structuredClone(s.model.source),draft=s.preview(cmd);
  assert(!s.model.rig.skins.some(i=>i.id===cmd.id));s.dispatch(cmd);
  const skin=s.model.rig.skins.at(-1),frame=layoutGeometry(s.model,s.index,{ids:[cmd.target],measure:false}).entries.get(cmd.target).matrix;
  assert.deepEqual(skin,draft.model.rig.skins.at(-1));assert.deepEqual(original,s.model.source);
  const pose=makeSkeleton(s.model.rig)({turn:10,bend:-22});
  const scales=new Map();
  skin.vertexWeights.forEach((row,i)=>{
    const p=at(frame,skin.mesh.vertices[i]);
    const owner=cmd.regions.find(({box:[x,y,r,b]})=>p[0]>=x&&p[0]<=r&&p[1]>=y-1e-8&&p[1]<=b+1e-8);
    if(!owner&&Object.keys(row).length>1)return;
    const bone=owner?.bone??'outside';assert.equal(row[bone],1);
    const q=at(pose.delta.get(bone),p);scales.set(bone,Math.max(scales.get(bone)??0,Math.hypot(q[0]-p[0],q[1]-p[1])));
  });
  assert.equal(scales.get('outside'),0);assert(scales.get('upper')>1&&scales.get('lower')>1);
  s.dispatch({op:'undo'});assert(!s.model.rig.skins.some(i=>i.id===cmd.id));s.dispatch({op:'redo'});assert.deepEqual(s.model.rig.skins.at(-1),skin);
});

test('ambiguous overlaps, missing support, stale observations and replacing an existing skin are atomic',()=>{
  const s=setup(),original=s.model.revision;
  for(const [patch,error] of [
    [{regions:[cmd.regions[0],{...cmd.regions[1],box:[48,92,70,110]}]},/重叠/],
    [{regions:[{...cmd.regions[0],box:[220,200,235,215]}]},/之外/],
    [{regions:[{...cmd.regions[0],margin:0}]},/过渡/],
    [{fixedBone:'missing'},/现有骨骼/],[{expectSourceFingerprint:'stale'},/指纹/],
    [{render:'unexpected'},/绘制方式/]
  ])assert.throws(()=>s.dispatch({...cmd,...patch}),error);
  assert.equal(original,s.model.revision);s.dispatch({...cmd,expectSourceFingerprint:sourceFingerprint(s.model)});
  assert.throws(()=>s.dispatch(cmd),/显式替换/);
  s.dispatch({...cmd,replace:true,regions:cmd.regions.slice(0,1)});assert.equal(s.model.rig.skins.at(-1).regionBinding.regions.length,1);
});

test('a rotated ankle edge keeps the whole zero-weight side fixed in a reflected SVG parent',()=>{
  const s=setup(),axis=[[28,95],[59,98]],frame=regionFrame(axis),back=invert(frame);
  const local=boxInFrame(back,[24,93,70,112]),box=[local[0],5,local[2],local[3]];
  const recipe={...cmd,frame:axis,regions:[{bone:'upper',box,margin:5}]};
  s.dispatch(recipe);const skin=s.model.rig.skins.at(-1),root=layoutGeometry(s.model,s.index,{ids:[cmd.target],measure:false}).entries.get(cmd.target).matrix;
  const below=[],fixed=[];
  skin.mesh.vertices.forEach((p,i)=>{const [x,y]=at(back,at(root,p)),w=skin.vertexWeights[i];
    if(y<1e-7){assert.deepEqual(w,{outside:1});fixed.push(y);}
    if(x>=box[0]-1e-7&&x<=box[2]+1e-7&&y>5-1e-7&&y<=box[3]+1e-7){assert.deepEqual(w,{upper:1});below.push(y);}
  });
  assert(fixed.length>1&&below.length>1);assert.deepEqual(skin.regionBinding.frame,axis);
  s.dispatch({op:'undo'});assert.throws(()=>s.dispatch({...recipe,frame:[axis[0],axis[0]]}),/重合/);
});
