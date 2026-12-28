import {boneMotion,finalMotion} from './template-skeleton.mjs';
import {partSpace,skinMaterial,shapeOffsets,constraintMotion} from './template-space.mjs';
import {restBoneFrames} from './skeleton.mjs';
import {cageBounds} from './skin-extend.mjs';

const unchanged=v=>v,negate=v=>-v;
const reflect=([x,y])=>[-x,y];
const relative=r=>r.rule?.mode??'override';

function parameterMap(rig,row,dest,mirror,fit){
  if(relative(row)!==relative(dest))throw Error('参数键的覆盖、相加或相乘方式不一致');
  if(!mirror&&!fit)return unchanged;
  if(relative(row)==='multiply')return unchanged;
  const a=rig.parameters[row.target],b=rig.parameters[dest.target],scale=(b.max-b.min)/(a.max-a.min);
  if(relative(row)==='add')return v=>v*scale*(mirror?-1:1);
  return v=>{
    const u=(v-a.min)/(a.max-a.min);
    return b.min+(mirror?1-u:u)*(b.max-b.min);
  };
}

function offsetsMap(rig,row,dest,{mirror,maxDistance=0,bones={}}){
  if(row.type!=='deform'){
    if(dest.keys.length&&row.keys[0][1].length!==dest.keys[0][1].length)throw Error('导向或边界的点数不同');
    if(!mirror)return unchanged;
    return shapeOffsets(reflect,id=>bones[id]??id);
  }
  const skin=id=>rig.skins.find(s=>s.id===id),a=skin(row.target),b=skin(dest.target);
  if(a===b&&!mirror)return unchanged;
  const space=partSpace(cageBounds(a.mesh.vertices),cageBounds(b.mesh.vertices),mirror);
  return skinMaterial(space,a,b.mesh,maxDistance,id=>bones[id]??id).deform;
}

export function valueTransfer(rig,row,dest,options){
  const {type,channel:c,target}=row,{mirror,fit}=options;
  if(dest.type!==type||dest.channel!==c)throw Error('复制目标轨道的类型、通道必须一致');
  if(type==='param'||type==='partner')return parameterMap(rig,row,dest,mirror,fit);
  if(c==='offsets')return offsetsMap(rig,row,dest,options);
  if(!mirror&&!fit)return unchanged;
  if(type==='bone'||type==='final'){
    const a=rig.bones.find(b=>b.id===target),b=rig.bones.find(b=>b.id===dest.target);
    if(type==='bone')return boneMotion(a,b,c,mirror);
    const {world}=restBoneFrames(rig.bones);
    return finalMotion(a,b,c,mirror,world.get(target),world.get(dest.target));
  }
  if(type==='constraint'){
    const get=id=>rig.constraints.find(o=>o.id===id);
    return constraintMotion(get(target),get(dest.target),c,mirror);
  }
  if(mirror&&type==='spring')return negate;
  if(mirror&&type==='projection'&&c.startsWith('shear'))return negate;
  return unchanged;
}
