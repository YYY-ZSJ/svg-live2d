import {mul,surfaceMatrix,unit} from './geometry.mjs';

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
