import {at,unit} from './geometry.mjs';
import {axisVectorInverse} from './skeleton-transform.mjs';

const pair=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);

export function motionParents(bones,id){
  const byId=new Map(bones.map(b=>[b.id,b])),parents=[];
  for(let b=byId.get(id);b;b=byId.get(b.parent)){
    if(parents.includes(b.id))throw Error('接触骨的父级循环 '+b.id);
    parents.push(b.id);
  }
  return parents;
}

export function checkContact(c,bones){
  if(!motionParents(bones,c.from).includes(c.bone))throw Error('接触校正只能移动自身或运动父骨 '+c.id);
  if(!pair(c.point)||!pair(c.target)||!['x','y','xy'].includes(c.axis??'xy'))
    throw Error('请指定骨内接触点、目标点和校正方向 '+c.id);
  if(c.targetBone!=null){
    const ancestors=motionParents(bones,c.targetBone);
    if(!ancestors.length||ancestors.includes(c.bone))throw Error('参考骨不存在或会随校正骨一同移动 '+c.id);
  }
}

export function contactOffset(point,target,axis='xy'){
  return [axis==='y'?0:target[0]-point[0],axis==='x'?0:target[1]-point[1]];
}

export function pinContact(c,byId,local,world){
  const before=at(world.get(c.from),c.point);
  const target=c.targetBone?at(world.get(c.targetBone),c.target):c.target;
  const diff=contactOffset(before,target,c.axis),mix=c.mix??1;
  const parent=world.get(byId.get(c.bone).parent)??unit;
  const [dx,dy]=axisVectorInverse(parent,...diff);
  const p=local.get(c.bone);
  p.x+=dx*mix;p.y+=dy*mix;
  return {before,weight:mix};
}

// Measure the visible point after all subsequent constraints, bakes and projection.
export function finishContact(c,record,world){
  const point=at(world.get(c.from),c.point);
  const target=c.targetBone?at(world.get(c.targetBone),c.target):c.target.slice();
  const error=Math.hypot(...contactOffset(point,target,c.axis));
  return {...record,point,target,error};
}
