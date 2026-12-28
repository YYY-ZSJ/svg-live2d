import {boneMotion,finalMotion,skeletonScale} from './template-skeleton.mjs';
import {shapeOffsets,constraintMotion} from './template-space.mjs';
import {restBoneFrames} from './skeleton.mjs';
import {collections,prepareProperty} from './property-tracks.mjs';

const unchanged=v=>v;
const negate=v=>-v;
export const mapKeys=(keys,fn)=>keys.map(([t,value,...shape])=>[t,fn(value),...shape]);

export function propertyMapper(template,links,options){
  const {mirror,parts={},choices={}}=options;
  const {rig,bones,skins}=links;
  const scale=options.scale??skeletonScale(template.view,links.view);
  let sourceWorld,destWorld;
  function bone(id){
    const b=bones.get(id);
    if(!b)throw Error('缺少对应骨 '+id);
    return b;
  }
  function destination(row){
    const {kind,target}=row,key=collections[kind];
    if(key==='bones')return bone(target);
    const id=options[key]?.[target]??target;
    const item=rig[key]?.find(r=>r.id===id);
    if(!item)throw Error('缺少 '+kind+' 目标 '+id);
    return item;
  }
  function remap(row,dest){
    const {kind,target,channel:c}=row;
    if(kind==='bone'||kind==='final'){
      const src=template.bones.find(b=>b.id===target);
      if(!src)throw Error('没有源骨静止姿态 '+target);
      if(kind==='bone')return boneMotion(src,dest,c,mirror);
      sourceWorld??=restBoneFrames(template.bones).world;
      destWorld??=restBoneFrames(rig.bones).world;
      return finalMotion(src,dest,c,mirror,sourceWorld.get(target),destWorld.get(dest.id));
    }
    if(kind==='projection'&&mirror&&c.startsWith('shear')||kind==='spring'&&mirror)return negate;
    if(kind==='constraint'){
      const src=template.constraints?.find(a=>a.id===target);
      if(!src||dest.type!==src.type)throw Error('约束缺失或类型不同 '+target);
      return constraintMotion(src,dest,c,mirror,scale);
    }
    if(kind==='bounds'||kind==='path'){
      const vector=([x,y])=>[x*scale*(mirror?-1:1),y*scale];
      return shapeOffsets(vector,id=>bone(id).id);
    }
    if(kind==='slot')return value=>value===null?null:choices[target]?.[value]??value;
    if(kind==='order')return array=>array?.map(id=>parts[id]??id)??null;
    return unchanged;
  }
  return (source,duration)=>{
    const {topology,...row}=source;
    const dest=row.kind==='deform'?skins.get(row.target):destination(row);
    if(row.kind==='deform'&&!dest?.material)throw Error('缺少对应网格 '+row.target);
    const map=row.kind==='deform'?dest.material.deform:remap(row,dest);
    const track={...row,target:dest.id,keys:mapKeys(row.keys,map)};
    return prepareProperty({rig},track,duration);
  };
}
