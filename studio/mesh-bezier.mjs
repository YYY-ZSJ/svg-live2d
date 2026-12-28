import {bezierOrdinate,bezierRoots,paramTolerance} from './bezier-polynomial.mjs';
import {at,unit} from './geometry.mjs';
import {pathSegments} from './path-data.mjs';
import {cutBezier} from './path-topology.mjs';
import {facesFor} from './skin-topology.mjs';
import {originalFaces} from './refinement-faces.mjs';
import {interpolate} from './skin-refinement.mjs';
import {cageBasis,cageMotion} from './skin-surface.mjs';

const materialTolerance=1e-7;
// Bounding the displacement at Bézier controls or the corners of a box bounds its interior.
const sameAt=(a,b,[x,y])=>
  Math.abs((a[0]-b[0])*x+(a[2]-b[2])*y+(a[4]-b[4]))<=materialTolerance&&
  Math.abs((a[1]-b[1])*x+(a[3]-b[3])*y+(a[5]-b[5]))<=materialTolerance;
const segmentCommands={2:'L',3:'Q',4:'C'};
const cross=(a,b,p)=>(b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]);
function curvePoint([a,b,c,d],t){
  return [bezierOrdinate(t,a[0],b[0],c?.[0],d?.[0]),bezierOrdinate(t,a[1],b[1],c?.[1],d?.[1])];
}

// A piecewise-affine disk with consistently oriented faces is injective when its boundary is simple.
export function simpleDiskBoundary(mesh,clearance=0){
  const edges=[...facesFor(mesh.triangles).values()],rim=edges.filter(e=>e.length===1).map(e=>e[0]);
  const vertices=new Set(mesh.triangles.flat()),next=new Map(rim.map(e=>[e.a,e.b]));
  if(!rim.length||vertices.size-edges.length+mesh.triangles.length!==1||next.size!==rim.length||
     edges.some(e=>e.length>2||(e.length===2&&e[0].a!==e[1].b)))return ()=>false;
  let current=rim[0].a;const seen=new Set();
  while(next.has(current)&&!seen.has(current)){seen.add(current);current=next.get(current);}
  if(current!==rim[0].a||seen.size!==rim.length)return ()=>false;
  function apart(a,b,c,d){
    const x=cross(a,b,c),y=cross(a,b,d);
    if(!clearance)return x*y>0;
    const limit=clearance*Math.hypot(b[0]-a[0],b[1]-a[1]);
    return x>limit&&y>limit||x< -limit&&y< -limit;
  }
  return points=>rim.every((edge,i)=>{
    const a=points[edge.a],b=points[edge.b];
    return rim.slice(i+1).every(other=>{
      if([edge.a,edge.b].some(v=>v===other.a||v===other.b))return true;
      const c=points[other.a],d=points[other.b];
      if([0,1].some(k=>Math.min(a[k],b[k])>Math.max(c[k],d[k])+clearance||Math.min(c[k],d[k])>Math.max(a[k],b[k])+clearance))return true;
      return apart(a,b,c,d)||apart(c,d,a,b);
    });
  });
}

function onEdge(a,b,p){
  const dx=b[0]-a[0],dy=b[1]-a[1],length=dx*dx+dy*dy;
  const u=((p[0]-a[0])*dx+(p[1]-a[1])*dy)/length;
  return u>=-paramTolerance&&u<=1+paramTolerance;
}
function faceAt(faces,point,ids){
  for(let j=0;j<(ids??faces).length;j++){
    const i=ids?ids[j]:j,[a,b,c]=faces[i],area=cross(a,b,c);
    if(area&&cross(a,b,point)/area>=-paramTolerance&&cross(b,c,point)/area>=-paramTolerance&&
       cross(c,a,point)/area>=-paramTolerance)return i;
  }
  return -1;
}

// On a verified simple disk, an interior point and a box clear of the rim certify
// containment. Include every face whose bounds overlap, even when only a corner touches.
export function materialAffineWindow(mesh,box){
  if(!box)return null;
  const [x,y,r,b]=box,faces=mesh.triangles.map(t=>t.map(i=>mesh.vertices[i]));
  const overlaps=points=>![[x,r],[y,b]].some(([lo,hi],axis)=>
    points.every(p=>p[axis]<lo)||points.every(p=>p[axis]>hi));
  if(faceAt(faces,[(x+r)/2,(y+b)/2])<0)return null;
  for(const owners of facesFor(mesh.triangles).values()){
    if(owners.length===1&&overlaps([mesh.vertices[owners[0].a],mesh.vertices[owners[0].b]]))return null;
  }
  const touched=faces.flatMap((tri,i)=>overlaps(tri)?[i]:[]);
  const corners=[[x,y],[r,y],[r,b],[x,b]];
  return matrices=>{
    const first=matrices[touched[0]];
    if(!touched.every(i=>corners.every(p=>sameAt(matrices[i],first,p))))return null;
    return corners.every(p=>sameAt(first,unit,p))?unit:first;
  };
}

// The control box contains the curve. Leave room for all three rounded
// subtract/multiply/add levels of a cubic cut and the two box endpoints.
function controlBounds(points){
  let [left,top]=points[0],right=left,bottom=top;
  for(let i=1;i<points.length;i++){
    const [x,y]=points[i];
    left=Math.min(left,x);right=Math.max(right,x);
    top=Math.min(top,y);bottom=Math.max(bottom,y);
  }
  const pad=32*Number.EPSILON*Math.max(1,Math.abs(left),Math.abs(right),Math.abs(top),Math.abs(bottom));
  return {left:left-pad,right:right+pad,top:top-pad,bottom:bottom+pad};
}

// Compare both projections against the same tests used by onEdge and roots.
function missesControlBox(a,b,box){
  const dx=b[0]-a[0],dy=b[1]-a[1],length=dx*dx+dy*dy;
  const left=box.left-a[0],right=box.right-a[0],top=box.top-a[1],bottom=box.bottom-a[1];
  const lo=(dx>=0?left:right)*dx+(dy>=0?top:bottom)*dy;
  const hi=(dx>=0?right:left)*dx+(dy>=0?bottom:top)*dy;
  if(lo/length>1+paramTolerance||hi/length < -paramTolerance)return true;
  // Keep a branch if normalization could round the nearer bound to zero.
  const min=dx*(dx>=0?top:bottom)-dy*(dy>=0?right:left);
  const max=dx*(dx>=0?bottom:top)-dy*(dy>=0?left:right);
  return (min>0&&min/max>0)||(max<0&&max/min>0);
}

// Maximise the same signed projections used by faceAt over the entire box.
// A point on a shared edge still belongs to the first matching original face.
function mayCover([a,b,c],box){
  const area=cross(a,b,c);
  if(!area)return false;
  function separated(p,q){
    const x=(q[1]>p[1])===(area>0)?box.left:box.right;
    const y=(q[0]>p[0])===(area>0)?box.bottom:box.top;
    return cross(p,q,[x,y])/area < -paramTolerance;
  }
  return !separated(a,b)&&!separated(b,c)&&!separated(c,a);
}

// Cache overlapping windows only where actual strokes visit the mesh. A full
// scan remains the fallback for wide curves and ill-conditioned coordinates.
function materialWindows(mesh,edges,faces){
  // Target four faces per cell. Two-by-two windows cover short strokes
  // straddling a cell boundary. Cap the cache and skip it on small meshes.
  const maxCellsPerAxis=24,facesPerCell=4;
  const n=Math.min(maxCellsPerAxis,Math.floor(Math.sqrt(faces.length/facesPerCell)));
  const all={edges};
  if(n<4)return ()=>all;
  const span=controlBounds(mesh.vertices),w=(span.right-span.left)/n,h=(span.bottom-span.top)/n;
  const cells=[];
  return box=>{
    const i=Math.floor((box.left-span.left)/w),j=Math.floor((box.top-span.top)/h);
    if(!(i>=0&&i<n&&j>=0&&j<n))return all;
    const key=j*n+i,left=span.left+i*w,top=span.top+j*h,right=left+2*w,bottom=top+2*h;
    if(!(box.left>=left&&box.right<=right&&box.top>=top&&box.bottom<=bottom))return all;
    if(!cells[key]){
      const region={left,top,right,bottom},ids=[];
      for(let k=0;k<faces.length;k++)if(mayCover(faces[k],region))ids.push(k);
      cells[key]={ids,edges:edges.filter(([a,b])=>!missesControlBox(a,b,region))};
    }
    return cells[key];
  };
}

function splitCurve(points,windows,faces){
  const times=[1],box=controlBounds(points),{edges,ids}=windows(box);
  for(const [a,b] of edges){
    if(missesControlBox(a,b,box))continue;
    for(const t of bezierRoots(points.map(p=>cross(a,b,p)))){
      if(t<=paramTolerance||t>=1-paramTolerance)continue;
      if(onEdge(a,b,curvePoint(points,t)))times.push(t);
    }
  }
  times.sort((a,b)=>a-b);
  let last=0;const spans=[];
  for(const t of times){
    if(t-last<=paramTolerance)continue;
    const face=faceAt(faces,curvePoint(points,(last+t)/2),ids);
    if(face<0)throw Error('笔触超出静止材质网格');
    if(spans.at(-1)?.face===face)spans.at(-1).end=t;else spans.push({face,end:t});
    last=t;
  }
  let remaining=points;last=0;
  const pieces=spans.map(({face,end})=>{
    const [part,rest]=end===1?[remaining,null]:cutBezier(remaining,(end-last)/(1-last));
    last=end;remaining=rest;
    return {face,points:part};
  });
  if(pieces.length>1)pieces[0].whole={points,faces:pieces.map(p=>p.face)};
  return pieces;
}

// A relative command or a smooth handle can move without changing its
// text. Reuse cuts only for identical resolved controls in the same cage.
function sameCurve(row,faces,raw,points){
  if(!row||row.faces!==faces||row.parts[0].raw!==raw)return false;
  const first=row.parts[0],saved=first.whole?.points??first.points;
  return points.length===saved.length&&points.every(([x,y],i)=>x===saved[i][0]&&y===saved[i][1]);
}

export function materialPathCompiler(mesh){
  const faces=mesh.triangles.map(t=>t.map(i=>mesh.vertices[i]));
  const edges=[...facesFor(mesh.triangles).values()].map(([{a,b}])=>[mesh.vertices[a],mesh.vertices[b]]);
  const windows=materialWindows(mesh,edges,faces);
  return (d,into=unit,prior)=>{
    const pieces=[];let start,last,open=false;
    function close(){
      if(!open)return;
      if(last[0]!==start[0]||last[1]!==start[1]){
        const closure=splitCurve([last,start],windows,faces);closure[0].closing=true;pieces.push(...closure);
      }
      pieces.push({type:'Z'});open=false;
    }
    const segments=pathSegments(d,{sourceCommands:true});
    if(prior)prior.length=segments.length;
    for(const [i,s] of segments.entries()){
      if(s.type==='M'){
        const afterOpen=open;
        close();start=last=at(into,s.end);
        const face=faceAt(faces,start,windows(controlBounds([start])).ids);
        if(face<0)throw Error('笔触起点位于材质网格外');
        pieces.push({type:'M',face,point:start,raw:s.command==='m'&&afterOpen?null:s.raw});open=true;continue;
      }
      if(s.type==='Z'){close();last=start;continue;}
      if(s.type==='A')throw Error('椭圆弧笔触使用原生材质采样');
      if(!open)throw Error('闭合后的相连子路径需要单独起点');
      const controls=s.c1?[s.from,s.c1,s.c2,s.end]:s.q?[s.from,s.q,s.end]:[s.from,s.end];
      const points=controls.map(p=>at(into,p)),row=prior?.[i];
      if(sameCurve(row,faces,s.raw,points))pieces.push(...row.parts);
      else{
        const parts=splitCurve(points,windows,faces);
        parts[0].raw=s.raw;
        if(prior)prior[i]={faces,parts};
        pieces.push(...parts);
      }
      last=points.at(-1);
    }
    close();return pieces;
  };
}

// 同一仿射面被多次切开会改变浏览器曲线的抗锯齿。
// 仅在完整原面、从属点吻合、每个子面都与原面一致时复用原来的分段。
// 不改姿态顶点、裁剪、原生采样或解除从属后的几何。
export function originalPathPlan(mesh){
  if(!mesh.refinements?.length)return;
  const faces=originalFaces(mesh);
  if(!faces)return;
  const base={vertices:mesh.vertices,triangles:faces.map(f=>f.t)},basis=cageBasis(base);
  function project(matrices,vertices){
    for(const {vertex,from,weights} of mesh.refinements){
      const p=vertices[vertex],q=interpolate(vertices,from,weights);
      if(p[0]===q[0]&&p[1]===q[1])continue;
      // 共边会经历变换和逆变换的舍入。限于局部点的坐标尺度，远处大数不影响手修。
      let scale=1;
      for(const i of from)scale=Math.max(scale,Math.abs(vertices[i][0]),Math.abs(vertices[i][1]));
      const roundoff=Math.min(materialTolerance,32*Number.EPSILON*scale);
      if(Math.abs(p[0]-q[0])>roundoff||Math.abs(p[1]-q[1])>roundoff)return;
    }
    const coarse=cageMotion(base,vertices,basis).matrices;
    for(const [j,{i,t}] of faces.entries()){
      const end=faces[j+1]?.i??matrices.length;
      for(let k=i;k<end;k++)for(const v of t)
        if(!sameAt(matrices[k],coarse[j],mesh.vertices[v]))return;
    }
    return coarse;
  }
  return {compile:materialPathCompiler(base),project};
}

// Match +value.toFixed(8). Outside the exact half-step range or on a
// rounded half-step the multiplication may obscure which side was closer.
const pathPrecision=8,decimalScale=10**pathPrecision,halfStepLimit=2**52;
function pathCoordinate(value){
  const scaled=value*decimalScale,nearest=Math.round(scaled);
  if(Math.abs(scaled)>=halfStepLimit||Math.abs(scaled-nearest)===.5)return +value.toFixed(pathPrecision);
  return nearest/decimalScale;
}

// Original source d is retained. Only the display path is written, in its original local space.
export function drawMaterialPath(pieces,matrices,back=unit){
  const xy=(m,p)=>{
    const [x,y]=at(back,at(m,p));
    return pathCoordinate(x)+' '+pathCoordinate(y);
  };
  const out=[];
  let penAtRest=true,startAtRest=true,rawPrevious=false;
  for(let i=0;i<pieces.length;i++){
    const p=pieces[i];
    if(p.type==='Z'){out.push('Z');penAtRest=startAtRest;rawPrevious=false;continue;}
    const m=matrices[p.face];
    if(p.type==='M'){
      startAtRest=sameAt(m,unit,p.point);
      out.push(p.raw&&startAtRest&&(p.raw[0]==='M'||penAtRest)?p.raw:'M'+xy(m,p.point));
      penAtRest=startAtRest;rawPrevious=false;continue;
    }
    // Keep the source primitive if the intervening faces have the same affine map.
    // Unnecessary subdivisions alter browser antialiasing even at zero local movement.
    const together=!p.whole||p.whole.faces.every(f=>p.whole.points.every(q=>sameAt(matrices[f],m,q)));
    let points=p.points;
    if(p.whole&&together){
      points=p.whole.points;i+=p.whole.faces.length-1;
    }
    if(p.closing&&together)continue;
    const original=p.raw&&together&&points.every(q=>sameAt(m,unit,q))&&(penAtRest||p.raw[0]===p.raw[0].toUpperCase())&&
      (!/^[sStT]/.test(p.raw)||rawPrevious);
    if(original)out.push(p.raw);
    else{
      let command=segmentCommands[points.length]+xy(m,points[1]);
      for(let j=2;j<points.length;j++)command+=' '+xy(m,points[j]);
      out.push(command);
    }
    rawPrevious=Boolean(original);penAtRest=sameAt(m,unit,points.at(-1));
  }
  return out.join(' ');
}
