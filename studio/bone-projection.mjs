import {at,invert,mul,rad,unit} from './geometry.mjs';
import {inheritedAxes,keepsLength,poseAxes,poseFrame} from './skeleton-transform.mjs';

export const projectionRest={scaleX:1,scaleY:1,shearX:0,shearY:0};

export function mixProjection(out,channel,value,weight,mode){
  const ref=projectionRest[channel],base=out[channel]??ref;
  if(mode==='add')out[channel]=ref?base*(1-weight+weight*value):base+weight*value;
  else out[channel]=(1-weight)*base+weight*value;
}

function projectAxis(m,index,scale=1,offset=0){
  const x=m[index],y=m[index+1],cos=scale*Math.cos(rad(offset)),sin=scale*Math.sin(rad(offset));
  m[index]=x*cos-y*sin;
  m[index+1]=x*sin+y*cos;
}

// A visible edge-on frame may be singular. Never feed it back to IK, physics or a bind inverse.
export function projectBones(bones,solved,local,signs,tracks,active,overrides){
  const result=new Map(solved),spaces=new Map();
  for(const b of bones){
    const absolute=overrides?.get(b.id);
    if(absolute){
      if(!absolute.every(Number.isFinite))throw Error('路径显示坐标无效 '+b.id);
      result.set(b.id,absolute);
      spaces.set(b.id,mul(absolute,invert(solved.get(b.id))));
      continue;
    }
    const key=active.has(b.id)&&tracks?.[b.id],parent=result.get(b.parent)??unit;
    const before=solved.get(b.parent)??unit;
    if(!key&&parent===before)continue;
    const p=local.get(b.id),basis=poseAxes(p);
    if(key){
      projectAxis(basis,0,key.scaleX,key.shearX);
      projectAxis(basis,2,key.scaleY,key.shearY);
    }
    // A collapsed parent can still position the joint. Use its solved axes when direction is undefined.
    const full=!b.inherit||b.inherit==='normal';
    const follow=keepsLength(b.inherit)||b.inherit==='worldStretch';
    const valid=follow&&Math.abs(parent[0]*parent[3]-parent[1]*parent[2])>=1e-9;
    const axes=full?parent:inheritedAxes(valid?parent:before,b.inherit,signs.get(b.parent));
    const m=mul(poseFrame(axes,b,p.angle),basis);
    [m[4],m[5]]=at(parent,[p.x,p.y]);
    if(!m.every(Number.isFinite))throw Error('翻面投影超出数值范围 '+b.id);
    result.set(b.id,m);
    const inherited=!key&&full?spaces.get(b.parent):null;
    spaces.set(b.id,inherited??mul(m,invert(solved.get(b.id))));
  }
  return {world:result,spaces};
}

export function boneReport({world,solvedWorld,mappings,follows,contacts,physics}){
  const out={bones:Object.fromEntries(world)};
  if(mappings)out.mappings=mappings;
  if(follows)out.follows=follows;
  if(contacts)out.contacts=contacts;
  if(solvedWorld!==world)out.solvedBones=Object.fromEntries(solvedWorld);
  if(physics!==undefined)out.bonePhysics=physics;
  return out;
}
