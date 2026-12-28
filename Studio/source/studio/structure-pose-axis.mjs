import {indexTree} from './document-read.mjs';
import {at,rotate} from './geometry.mjs';
import {layoutGeometry} from './vector-layout-geometry.mjs';
import {pathSegments} from './path-data.mjs';
import {centerArc,pointOnArc} from './path-arc.mjs';

const minimumAngle=.5; // Degrees. Small differences amplify the errors of rounded SVG coordinates.
const maxRelativeError=.005; // Fraction of the drawing's span, checked on each pair.

// Use the same landmarks after path data is rewritten in absolute coordinates.
// An adaptive tessellation can change its point count between two rotated arcs.
function landmarks({node:[tag,attrs],matrix,points}){
  if(tag!=='path')return {signature:tag,points};
  const local=[],types=[];
  for(const seg of pathSegments(attrs.d)){
    const arc=seg.arc&&centerArc(seg);
    types.push(arc?'A':seg.c1?'C':seg.q?'Q':['M','Z'].includes(seg.type)?seg.type:'L');
    if(arc)for(const t of [.25,.5,.75])local.push(pointOnArc(arc,t));
    if(seg.c1)local.push(seg.c1,seg.c2);
    if(seg.q)local.push(seg.q);
    if(seg.type!=='Z')local.push(seg.end);
  }
  return {signature:tag+types.join(''),points:local.map(p=>at(matrix,p))};
}

// Avoid flattening the many unchanged contours in a full character sheet.
// A use instance can move even when only its referenced artwork changed.
function candidates(a,b){
  function leaves(m){
    const {entries,unnamed}=layoutGeometry(m,indexTree(m.source.svg),{measure:false,includeUnnamed:true});
    const list=new Map();
    for(const [id,item] of entries){
      if(item.error)throw Error(id+' · '+item.error+'，可先单选要比较的绘片');
      if(!item.group)list.set(id,item);
    }
    return {list,unnamed};
  }
  const {list:first,unnamed:before}=leaves(a),{list:second,unnamed:after}=leaves(b);
  const signature=rows=>JSON.stringify(rows.map(item=>[item.matrix,item.node]));
  if(signature(before)!==signature(after))throw Error('无 ID 的绘片发生变化。请用 parts 指定所属组，或给两稿加相同的 ID');
  const ids=new Set([...first.keys(),...second.keys()]);
  for(const id of ids){
    const x=first.get(id),y=second.get(id);
    if(x&&y&&x.node[0]!=='use'&&x.matrix.every((v,i)=>v===y.matrix[i])&&
      JSON.stringify(x.node)===JSON.stringify(y.node))ids.delete(id);
  }
  return ids;
}

function draftShapes(model,ids){
  const {entries}=layoutGeometry(model,indexTree(model.source.svg),{ids,shapes:true});
  const batch=new Map();
  for(const [id,item] of entries){
    if(!ids.has(id))continue;
    if(item.error)throw Error(id+' · '+item.error+'，可先单选要比较的绘片');
    if(item.shapes?.length)batch.set(id,item.shapes.map(landmarks));
  }
  return batch;
}

function pairPoints(a,b,id){
  if(!a||!b)throw Error('找不到可测的同名绘片 '+id);
  if(a.length!==b.length||a.some((s,j)=>s.signature!==b[j].signature||s.points.length!==b[j].points.length))
    throw Error(id+' 的图形种类、路径段或点数不同，请使用同一绘片的姿态稿');
  return [a.flatMap(s=>s.points),b.flatMap(s=>s.points)];
}

function centroid(points){
  const [x,y]=points[0];
  let u=0,v=0;
  for(const [a,b] of points){u+=a-x;v+=b-y;}
  return [x+u/points.length,y+v/points.length];
}

// In 2D the rigid least-squares rotation is atan2(sum(cross), sum(dot)).
// Solve (I-R) pivot = translation without subtracting large page offsets.
function solve(before,after){
  const [x,y]=centroid(before),[u,v]=centroid(after);
  let dot=0,cross=0,radius=0;
  for(let i=0;i<before.length;i++){
    const a=before[i][0]-x,b=before[i][1]-y,c=after[i][0]-u,d=after[i][1]-v;
    dot+=a*c+b*d;cross+=a*d-b*c;
    radius=Math.max(radius,Math.hypot(a,b));
  }
  if(!Number.isFinite(dot+cross)||!Math.hypot(dot,cross))throw Error('姿态稿缺少可配对的不同位置');
  const radians=Math.atan2(cross,dot),angle=radians*180/Math.PI;
  if(Math.abs(angle)<minimumAngle)throw Error('转角不足 '+minimumAngle+'°，静止或纯平移无法确定支点');
  const k=.5/Math.tan(radians/2),dx=u-x,dy=v-y;
  const root=[x+dx/2-k*dy,y+dy/2+k*dx],map=rotate(root,angle);
  let maxError=0,tip,distance=0;
  for(let i=0;i<before.length;i++){
    const [a,b]=at(map,before[i]),[c,d]=after[i];
    maxError=Math.max(maxError,Math.hypot(a-c,b-d));
    const r=Math.hypot(c-root[0],d-root[1]);
    if(r>distance){tip=before[i];distance=r;}
  }
  if(!Number.isFinite(maxError)||maxError>2*radius*maxRelativeError)
    throw Error('两稿无法共用刚性支点，最大偏差 '+Number(maxError.toPrecision(4))+'，请检查缩放、变形或分开选片');
  return {root,tip,angle,maxError,count:before.length};
}

function posePairs(model,posed,targets){
  if(!Array.isArray(targets)||new Set(targets).size!==targets.length)throw Error('请先选择不重复的原稿绘片');
  if(!model.view.every((v,i)=>v===posed.view[i]))throw Error('两稿画幅坐标不同，请先统一 viewBox');
  const ids=targets.length?new Set(targets):candidates(model,posed);
  const first=draftShapes(model,ids),second=draftShapes(posed,ids);
  const tolerance=Math.max(...model.view.slice(2))*1e-8;
  const moved=[];
  for(const id of ids){
    const [a,b]=pairPoints(first.get(id),second.get(id),id);
    if(!targets.length&&!a.some(([x,y],j)=>Math.hypot(x-b[j][0],y-b[j][1])>tolerance))continue;
    moved.push({id,before:a,after:b});
  }
  if(!moved.length)throw Error('没有检测到移动的绘片');
  return moved;
}

function commonAxis(pairs){
  const before=pairs.flatMap(row=>row.before),after=pairs.flatMap(row=>row.after);
  if(before.length<2)throw Error('至少要有两个可配对的图形点');
  return {targets:pairs.map(row=>row.id),...solve(before,after)};
}

export function poseAxis(model,posed,targets=[]){
  return commonAxis(posePairs(model,posed,targets));
}

// Merge only movements indistinguishable at the drawing's existing coordinate
// precision. A named selection can still force separate controls for each side.
export function independentAxes(model,posed){
  const tolerance=Math.max(...model.view.slice(2))*1e-8,groups=[];
  for(const pair of posePairs(model,posed,[])){
    const same=groups.find(group=>pair.before.every((p,i)=>{
      const [x,y]=at(group.transform,p),[u,v]=pair.after[i];
      return Math.hypot(x-u,y-v)<=tolerance;
    }));
    if(same){same.parts.push(pair);continue;}
    try{
      const fit=commonAxis([pair]);
      groups.push({transform:rotate(fit.root,fit.angle),parts:[pair]});
    }catch(error){error.at=pair.id;throw error;}
  }
  return groups.map(group=>commonAxis(group.parts));
}
