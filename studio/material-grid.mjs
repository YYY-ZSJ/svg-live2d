import {at,invert} from './geometry.mjs';
import {regularCage} from './keyforms.mjs';

export const maxGridCells=32;

export function gridSkin(rig,target,bounds,cols,rows){
  const skin=rig.skins?.find(s=>s.target===target);
  if(skin?.mesh)return skin;
  if(rig.curves?.some(c=>c.target===target)||rig.meshLinks?.some(l=>l.target===target))throw Error('目标已有派生材质网格，请选择其主网格或独立的绘图对象');
  if(![cols,rows].every(n=>Number.isSafeInteger(n)&&n>=1&&n<=maxGridCells))throw Error('控制笼每轴需要 1 到 '+maxGridCells+' 个单元');
  if(!Array.isArray(bounds)||bounds.length!==4||!bounds.every(Number.isFinite)||bounds[2]<=0||bounds[3]<=0)throw Error('控制笼需要可测量的源对象边界');
  const base='material-'+target;let skinId=skin?.id??base,k=2;
  while(!skin&&rig.skins?.some(s=>s.id===skinId))skinId=base+'-'+k++;
  return {...skin,id:skinId,target,mesh:regularCage(...bounds,cols,rows)};
}

// Mix an equal number of uniform and local samples on each axis. Inverting the
// resulting cumulative distribution keeps the boundary and triangle winding.
export function concentrateGrid(mesh,{bounds,localToRoot},[x,y,w,h]){
  const undo=invert(localToRoot);
  const corners=[[x,y],[x+w,y],[x,y+h],[x+w,y+h]].map(p=>at(undo,p));
  const axes=[0,1].map(i=>{
    const start=bounds[i],span=bounds[i+2];
    const ratios=corners.map(p=>(p[i]-start)/span);
    const left=Math.max(0,Math.min(...ratios)),right=Math.min(1,Math.max(...ratios));
    if(right<=left)throw Error('detail 没有覆盖所选对象的网格');
    return value=>{
      const t=2*(value-start)/span;
      if(t<=left)return value+(value-start);
      if(t>=right+1)return value-(start+span-value);
      return start+span*(left+(t-left)*(right-left)/(1+right-left));
    };
  });
  return {...mesh,vertices:mesh.vertices.map(([u,v])=>[axes[0](u),axes[1](v)])};
}
