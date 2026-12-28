import {at,invert,mul,rotate,strandMatrix,surfaceMatrix,unit} from './geometry.mjs';
import {buildKeyform} from './keyforms.mjs';

// Listed outer-to-inner, like SVG parent and child groups. A legacy surface has one project view.
export const projectView='@project';
export function surfaceCameras(rig,s){
  const names=s.views??[projectView];
  if(!Array.isArray(names)||!names.length||new Set(names).size!==names.length)throw Error('表面投影链为空或重复 '+s.id);
  return names.map(name=>{
    const v=name===projectView?rig.projection:rig.viewControls?.find(c=>c.id===name);
    if(!v)throw Error('表面引用的视角不存在 '+s.id+' / '+name);
    return v;
  });
}
export function projectSurface(cameras,s,pose){
  if(cameras.length===1)return surfaceMatrix(cameras[0],s,pose);
  return cameras.reduce((parent,c)=>mul(parent,surfaceMatrix(c,s,pose)),unit);
}

export function viewKeys(rig,surface){
  const keys=(rig.viewShapes??[]).filter(f=>f.surface===surface).map(f=>buildKeyform(f));
  return keys.length?pose=>keys.reduce((m,sample)=>mul(sample(pose).matrix,m),unit):null;
}

// Projection and strand motion are sampled in the same spaces for both renderers.
export function bindProjection(rig,hair){
  const surfaces=(rig.surfaces??[]).map(s=>({s,cameras:surfaceCameras(rig,s),correct:viewKeys(rig,s.id)}));
  return pose=>{
    const bone=rig.bone?rotate(rig.bone.pivot,pose[rig.bone.roll]):unit;
    const planes=new Map(),local=new Map(),landmarks={};
    for(const {s,cameras,correct} of surfaces){
      const plane=projectSurface(cameras,s,pose);
      planes.set(s.id,correct?mul(plane,correct(pose)):plane);
    }
    for(const {s} of surfaces){
      const matrix=planes.get(s.id);
      local.set(s.id,s.parent?mul(invert(planes.get(s.parent)),matrix):matrix);
      landmarks[s.id]=at(mul(bone,matrix),s.center);
    }
    let rootError=0,tipTravel=0;
    const strands=hair.map(strand=>{
      const m=strandMatrix(strand,pose[rig.projection.yaw],pose[rig.projection.pitch]);
      const distance=p=>{const q=at(m,p);return Math.hypot(q[0]-p[0],q[1]-p[1]);};
      rootError=Math.max(rootError,distance(strand.root));tipTravel=Math.max(tipTravel,distance(strand.tip));
      return m;
    });
    return {bone,local,landmarks,strands,rootError,tipTravel};
  };
}
