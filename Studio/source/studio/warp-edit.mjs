import {regularCage} from './keyforms.mjs';

// Adding whole cells preserves every old knot and the clamped displacement outside the old lattice.
export function growWarp(d,{left=0,right=0,top=0,bottom=0}){
  if(d.kind!=='warp'||![left,right,top,bottom].every(v=>Number.isInteger(v)&&v>=0))throw Error('扩边需要弯曲格和非负整数格数');
  const {cols,rows,bounds:[x,y,w,h]}=d.grid,n=cols+left+right,m=rows+top+bottom;
  if(n>32||m>32)throw Error('扩边后每轴不得超过 32 格');
  const grid={cols:n,rows:m,bounds:[x-w*left/cols,y-h*top/rows,w*n/cols,h*m/rows]};
  const map=Array.from({length:(n+1)*(m+1)},(_,i)=>{
    const col=Math.min(cols,Math.max(0,i%(n+1)-left));
    const row=Math.min(rows,Math.max(0,Math.floor(i/(n+1))-top));
    return row*(cols+1)+col;
  });
  const keys=d.keys.map(k=>k.value.offsets?{...k,value:{...k.value,offsets:map.map(i=>[...k.value.offsets[i]])}}:k);
  return {...d,grid,keys};
}

const pair=a=>Array.isArray(a)&&a.length===2&&a.every(Number.isFinite);
const neighbourCache=mesh=>{
  const edges=mesh.vertices.map(()=>new Set());
  for(const face of mesh.triangles)for(const i of face)for(const j of face)if(i!==j)edges[i].add(j);
  return edges.map(row=>[...row]);
};

// Resample by distance. Pointer event frequency must not control the deformation.
export function strokeSamples(path,radius){
  if(!Array.isArray(path)||!path.length||!path.every(pair)||!(Number.isFinite(radius)&&radius>0))throw Error('笔迹需要有效的坐标序列和正半径');
  const step=radius/4,out=[path[0]];
  let carry=0;
  for(let i=1;i<path.length;i++){
    const a=path[i-1],dx=path[i][0]-a[0],dy=path[i][1]-a[1],len=Math.hypot(dx,dy);
    if(len===0)continue;
    if(!Number.isFinite(len)||out.length+len/step>4096)throw Error('笔迹过长，请增大半径或分笔绘制');
    let next=step-carry;
    while(next<=len){
      out.push([a[0]+dx*next/len,a[1]+dy*next/len]);next+=step;
    }
    carry=len-(next-step);
  }
  if(carry>1e-8)out.push(path.at(-1));
  return out;
}

function dab(mesh,before,center,delta,mode,radius,strength,neighbours){
  return mesh.vertices.map((p,i)=>{
    const v=[p[0]+before[i][0]-center[0],p[1]+before[i][1]-center[1]],dist=Math.hypot(...v);
    if(dist>=radius)return before[i];
    const t=1-dist/radius,weight=strength*t*t*(3-2*t);
    return before[i].map((base,j)=>{
      let change=delta[j];
      if(mode==='inflate')change=v[j];
      if(mode==='smooth'){
        const peers=neighbours[i];
        change=peers.reduce((s,k)=>s+before[k][j],0)/peers.length-base;
      }
      return base+weight*change;
    });
  });
}

export function brushWarp(d,{at,center,path,radius,mode='move',delta=[0,0],strength=1}){
  if(d.kind!=='warp'||!Array.isArray(at)||(!path&&!pair(center))||!pair(delta)||!Number.isFinite(radius)||radius<=0||
    !Number.isFinite(strength)||Math.abs(strength)>1||!['move','inflate','smooth'].includes(mode))
    throw Error('请指定有效笔刷、半径、中心和力度');
  const {bounds,cols,rows}=d.grid,mesh=regularCage(...bounds,cols,rows);
  const key=d.keys.find(k=>k.at.join()===at.join());
  if(!key)throw Error('请先保存待修格点');
  let offsets=key.value.offsets??mesh.vertices.map(()=>[0,0]);
  const neighbours=mode==='smooth'?neighbourCache(mesh):null;
  if(!path)offsets=dab(mesh,offsets,center,delta,mode,radius,strength,neighbours);
  else{
    const samples=strokeSamples(path,radius);
    if(mode!=='move')offsets=dab(mesh,offsets,samples[0],delta,mode,radius,strength,neighbours);
    for(let i=1;i<samples.length;i++){
      const prev=samples[i-1],point=samples[i],move=[point[0]-prev[0],point[1]-prev[1]];
      const step=mode==='move'?strength:strength*Math.min(1,Math.hypot(...move)/radius);
      offsets=dab(mesh,offsets,mode==='move'?prev:point,move,mode,radius,step,neighbours);
    }
  }
  if(offsets.every((p,i)=>p.every((n,j)=>n===(key.value.offsets?.[i][j]??0))))return d;
  return {...d,keys:d.keys.map(k=>k===key?{...key,value:{...key.value,offsets}}:k)};
}
