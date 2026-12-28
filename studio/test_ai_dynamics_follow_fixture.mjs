import {readFileSync} from 'node:fs';
import {restBoneFrames} from './skeleton.mjs';
import {at} from './geometry.mjs';

export const latch=()=>JSON.parse(readFileSync(new URL('./examples/ai-latch.svgrig.json',import.meta.url)));
export const capture=(space='local',tolerance=.04)=>({bones:'fold',bake:{id:'catch',space,tolerance,layer:true,from:.49,to:.95}});

export function ordered(order){
  const m=latch();
  m.source.svg.push(['path',{id:'rail',d:'M51 69 C62 58 84 122 93 95',fill:'none'}]);
  m.rig.bones.push({id:'pin',x:81,y:83,length:3,angle:0},{id:'tail',parent:'end',x:31,y:0,angle:0,length:65});
  const path={id:'guide',type:'path',path:'rail',bones:['pin'],positionMode:'percent'};
  const aim={id:'aim',type:'ik',bones:['fold'],targetBone:'pin',mix:.37};
  const earlier=m.rig.constraints;
  m.rig.constraints=order?[path,aim,...earlier]:[...earlier,aim,path];
  m.animation.propertyTracks.push({id:'point',kind:'constraint',target:'guide',channel:'position',keys:[[0,20],[.56,79],[.61,18],[1,41]]});
  return m;
}

export function costume(wear){
  const m=latch();
  m.rig.bones.push({id:'tail',parent:'end',x:31,y:0,angle:85,length:47},
    {id:'spare',parent:'end',x:31,y:0,angle:0,length:250},{id:'other',x:180,y:34,angle:5,length:17});
  const axis=restBoneFrames(m.rig.bones).world.get('tail'),tip=at(axis,[0,0]);
  m.source.svg.push(['circle',{id:'tip',cx:String(tip[0]),cy:String(tip[1]),r:'2'}],
    ['path',{id:'ribbon',d:'M'+tip+' L'+at(axis,[47,0]),stroke:'#8a3646'}]);
  m.rig.skins.push({id:'tag',target:'ribbon',weights:{tail:1}});
  m.rig.slots=[{id:'trim',active:'plain',choices:{plain:'tip',long:'ribbon'}}];
  m.rig.outfits=[{id:'store',choices:{},bones:['tail','spare']},{id:'festival',choices:{trim:{plain:'long'}}}];
  m.rig.outfitStack=wear?['festival']:[];
  m.animation.propertyTracks.push({id:'swap',kind:'slot',target:'trim',channel:'attachment',keys:[[0,null],[.52505,'plain'],[.52530,null]]},
   {id:'flare',kind:'bone',target:'tail',channel:'scaleX',keys:[[0,1],[.525,1],[.5252,3],[.5254,1]]});
  return m;
}

export function cases(){
  const long=latch(),zoom=latch();
  long.rig.bones.push({id:'tail',parent:'end',x:31,y:0,angle:0,length:160});
  zoom.animation.propertyTracks.push({id:'zoom',kind:'projection',target:'end',channel:'scaleX',
    keys:[[0,1],[.525,2.5],[.7,1]]});
  return [['latch',latch(),1],['path-ik',ordered(true),2],['ik-path',ordered(false),2],
    ['costume',costume(true),2],['off',costume(false),1],['extended',long,2,.08],['projection',zoom,1]];
}
