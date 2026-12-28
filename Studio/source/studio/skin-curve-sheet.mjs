import {makeHairMaterialField} from './hair-material-field.mjs';

// Curves explicitly bound to the same continuous painted SVG share one tessellation.
// Separate objects keep their own SVG compositing even if their geometry or paint matches.
const epsilon=1e-8;
const mix=(a,b,t)=>a.map((x,i)=>x+(b[i]-x)*t);
const delta=(a,b)=>a.map((x,i)=>x-b[i]);
const cross=(a,b)=>a[0]*b[1]-a[1]*b[0];
const dist=(a,b)=>Math.hypot(...delta(a,b));
const unique=xs=>xs.sort((a,b)=>a-b).filter((n,i,a)=>!i||n-a[i-1]>epsilon);
const spanOf=r=>r.source.parent.span.map(v=>(v+1)/2);

export function sectionTrimKnots(curve,arc) {
  const corners=Object.values(curve.sheet?.trim??{}).flat();
  if(!corners.length)return [];
  if(!curve.sectionAxis)throw Error('分界折线需要显式平行截面方向');
  const levels=p=>p[0]*curve.sectionAxis[0]+p[1]*curve.sectionAxis[1],stations=[];
  const heights=arc.points.map(levels);
  for(const q of corners)for(let i=1;i<heights.length;i++){
    const h=heights[i]-heights[i-1];
    if(Math.abs(h)<epsilon)continue;
    const t=(levels(q)-heights[i-1])/h;
    if(t>0&&t<1)stations.push(arc.u[i-1]+(arc.u[i]-arc.u[i-1])*t);
  }
  return stations;
}

function trimAt(a,b,rail,fallback) {
  if(!rail)return fallback;
  const section=delta(b,a),hits=[];
  for(let k=1;k<rail.length;k++){
    const start=rail[k-1],line=delta(rail[k],start),det=cross(section,line);
    if(Math.abs(det)<=epsilon)continue;
    const offset=delta(start,a),s=cross(offset,section)/det;
    if(s>=-epsilon&&s<=1+epsilon)hits.push(cross(offset,line)/det);
  }
  const intersections=unique(hits);
  if(intersections.length>1)throw Error('归属分界在同一截面有多个交点，请拆分曲面');
  return intersections[0]??fallback;
}

function branchColumns(members) {
  const columns=new Map(members.map(r=>[r.id,[0,1]]));
  for(const r of [...members].reverse()){
    columns.set(r.id,unique(columns.get(r.id)));
    if(!r.source.parent)continue;
    const [a,b]=spanOf(r),parent=columns.get(r.source.parent.id);
    parent.push(...columns.get(r.id).map(t=>a+(b-a)*t));
  }
  return columns;
}

function checkRestOverlap(vertices,triangles) {
  const bounds=triangles.map((t,index)=>{
    const pts=t.map(i=>vertices[i]),xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]);
    return {index,pts,left:Math.min(...xs),right:Math.max(...xs),top:Math.min(...ys),bottom:Math.max(...ys)};
  }).sort((a,b)=>a.left-b.left);
  function separated(a,b){
    return a.some((p,i)=>{
      const d=delta(a[(i+1)%3],p),tol=epsilon*Math.hypot(...d);
      return b.every(q=>cross(d,delta(q,p))<=tol);
    });
  }
  for(let i=0;i<bounds.length;i++){
    const a=bounds[i];
    for(let j=i+1;j<bounds.length&&bounds[j].left<a.right-epsilon;j++){
      const b=bounds[j];
      if(b.top>=a.bottom-epsilon||a.top>=b.bottom-epsilon)continue;
      if(!separated(a.pts,b.pts)&&!separated(b.pts,a.pts))
        throw Error('共同材料的静止网格面积重叠，三角形 '+a.index+' 与 '+b.index+'。请指定分界或使用独立绘片表达半透明交叠');
    }
  }
}

export function makeCurveSheets(items) {
  const groups=new Map();
  for(const r of items.values())if(r.source.sheet){
    const target=r.source.target;
    if(!groups.has(target))groups.set(target,[]);
    groups.get(target).push(r);
  }
  const merged=new Map([...groups].map(([id,members])=>[id,makeSheet(members)]));
  for(const r of items.values())if(r.source.materialField)merged.set(r.source.target,makeHairMaterialField(r));
  return merged;
}

function makeSheet(members) {
  if(members.filter(r=>!r.source.parent).length!==1)throw Error('共同材料的曲线需要一条主束，交叉或不相连的绘片请独立绑定');
  const ids=new Set(members.map(r=>r.id));
  for(const r of members){
    const p=r.source.parent;
    if(p&&(!ids.has(p.id)||p.at!==1))throw Error('共同材料只支持同一绘图对象内的父束末端分叉 '+r.id);
    if(r.source.caps?.some(Boolean))throw Error('共同材料的端盖请作为中线末段显式建模');
  }
  const columns=branchColumns(members),mesh={vertices:[],triangles:[]},binding=[],regions=new Map();
  for(const r of members){
    const fractions=columns.get(r.id),rows=[],faces=[],trim=r.source.sheet.trim??{};
    for(let station=0;station<r.u.length;station++){
      const offset=2*station,[a,b]=r.mesh.vertices.slice(offset,offset+2);
      const lo=Math.max(0,trimAt(a,b,trim.start,0)),hi=Math.min(1,trimAt(a,b,trim.end,1));
      if(hi-lo<epsilon)throw Error('分界截掉了完整截面，请检查归属方向 '+r.id);
      const row=fractions.map(s=>{
        const t=lo+(hi-lo)*s,point=mix(a,b,t);
        if(station===0&&r.source.parent){
          const [begin,end]=spanOf(r),parent=regions.get(r.source.parent.id),u=begin+(end-begin)*s;
          const j=parent.columns.findIndex(v=>Math.abs(v-u)<epsilon),id=parent.rows.at(-1)[j];
          if(id==null||dist(mesh.vertices[id],point)>1e-6)throw Error('共同材料的整个父子截面必须重合 '+r.id);
          return id;
        }
        const id=mesh.vertices.length;mesh.vertices.push(point);binding.push({curve:r.id,offset,t});return id;
      });
      const prev=rows.at(-1);
      if(prev)for(let j=1;j<row.length;j++){
        faces.push(mesh.triangles.length,mesh.triangles.length+1);
        mesh.triangles.push([prev[j-1],row[j-1],row[j]],[prev[j-1],row[j],prev[j]]);
      }
      rows.push(row);
    }
    regions.set(r.id,{columns:fractions,rows,faces});
  }
  checkRestOverlap(mesh.vertices,mesh.triangles);
  const posed=frame=>binding.map(({curve,offset,t})=>{
    const p=frame.get(curve).vertices;return mix(p[offset],p[offset+1],t);
  });
  return {mesh,posed,regions:Object.fromEntries(regions)};
}
