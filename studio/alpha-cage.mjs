import {sampleAlpha} from './exposure-render.mjs';
import {importDrawing} from './svg-dom.mjs';
import {restBoneFrames} from './skeleton.mjs';
import {at,invert} from './geometry.mjs';

// Cover every non-transparent sampled pixel. Split rows/columns through joints without T-junctions.
function cuts(length,count,joints){
  const step=length/count,axis=[0];
  for(let i=0;i<count;i++){
    if(joints.some(v=>v>=i*step&&v<(i+1)*step))axis.push(Math.round((i+.5)*step));
    axis.push(Math.round((i+1)*step));
  }
  return [...new Set(axis)];
}

export function occupiedCage(grid,alpha,density,joints=[]){
  const {x,y,w,h,step}=grid;
  if(!Number.isInteger(density)||density<2||density>24)throw Error('轮廓密度应在 2 到 24 格之间');
  const size=Math.max(w,h)/density;
  const columns=cuts(w,Math.ceil(w/size),joints.map(p=>(p[0]-x)/step));
  const rows=cuts(h,Math.ceil(h/size),joints.map(p=>(p[1]-y)/step));
  const vertices=[],triangles=[],indices=new Map();
  function vertex(i,j){
    const key=i+','+j;
    if(!indices.has(key))indices.set(key,vertices.push([x+columns[i]*step,y+rows[j]*step])-1);
    return indices.get(key);
  }
  function occupied(i,j){
    const left=Math.max(0,columns[i]-1),right=Math.min(w,columns[i+1]+1);
    for(let row=Math.max(0,rows[j]-1);row<Math.min(h,rows[j+1]+1);row++)
      if(alpha.subarray(row*w+left,row*w+right).some(Boolean))return true;
    return false;
  }
  for(let j=0;j<rows.length-1;j++)for(let i=0;i<columns.length-1;i++){
    if(!occupied(i,j))continue;
    const a=vertex(i,j),b=vertex(i+1,j),c=vertex(i+1,j+1),d=vertex(i,j+1);
    triangles.push([a,b,c],[a,c,d]);
  }
  if(!vertices.length)throw Error('未测得可见轮廓，请先检查对象和遮罩');
  return {vertices,triangles};
}

export async function alphaCage(model,target,{bounds,localToRoot},density,refine){
  const host=document.createElement('div'),[x,y,w,h]=bounds;
  host.style.cssText='position:fixed;left:-100000px;top:0;width:800px;height:800px;pointer-events:none';
  document.body.append(host);
  try{
    const svg=importDrawing(host.attachShadow({mode:'open'}),model.source.svg,model.view,model.resources);
    const node=svg.getElementById(target),step=Math.max(w,h)/768;
    const grid={x,y,step,w:Math.ceil(w/step),h:Math.ceil(h/step)};
    const alpha=await sampleAlpha(svg,node,grid,[node],[]);
    const back=invert(localToRoot),joints=[];
    if(refine)for(const m of restBoneFrames(model.rig.bones??[]).world.values()){
      const p=at(back,[m[4],m[5]]);
      if(p[0]>=x&&p[0]<=x+w&&p[1]>=y&&p[1]<=y+h)joints.push(p);
    }
    return occupiedCage(grid,alpha,density,joints);
  }finally{host.remove();}
}
