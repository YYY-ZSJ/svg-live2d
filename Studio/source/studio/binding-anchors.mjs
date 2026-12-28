import {aperturePath} from './eye-fit.mjs';
import {pointsOf} from './path-data.mjs';
import {parseTransform} from './vector-transform.mjs';
import {at,invert,mul,unit} from './geometry.mjs';

// A saved anchor refers to a source segment, in its original SVG user space.
// Capture once. A topology change requires an explicit rebind, never a per-frame closest-point search.
export function sourceSpaces(tree) {
  const spaces=new Map();
  function visit(node,parent) {
    if (!Array.isArray(node)) return;
    const [tag,a]=node;
    const matrix=a.transform?mul(parent,parseTransform(a.transform)):parent;
    if (a.id) spaces.set(a.id,{local:matrix,parent});
    for (const child of node.slice(2)) visit(child,matrix);
  }
  visit(tree,unit);
  return spaces;
}
function pathSamples(index,spaces,ids,reference) {
  if(!spaces.has(reference))throw Error('找不到绑定参考系 '+reference);
  const inv=invert(spaces.get(reference).local), samples=new Map();
  for (const id of ids) {
    const node=index.get(id);
    const d=id===reference?aperturePath(node):node?.[0]==='path'?node[1].d:undefined;
    if (!d) throw Error('附着源路径不存在，请选择现有路径执行 binding.rebind '+id);
    const transform=mul(inv,spaces.get(id).local), points=pointsOf(d);
    samples.set(id,{topology:points.map(p=>p.cmd+p.kind[0]).join('/'),coords:points.map(p=>at(transform,[p.x,p.y]))});
  }
  return samples;
}
function anchor(position,samples) {
  let closest=null, distance=Infinity;
  for (const [id,{coords,topology}] of samples) coords.forEach(([x,y],index)=>{
    const d=Math.hypot(x-position[0],y-position[1]);
    if (d<distance) {distance=d;closest={id,index,topology,offset:[position[0]-x,position[1]-y]};}
  });
  if (!closest) throw Error('重绑需要至少一条具有控制点的源路径');
  return closest;
}
function resolve(a,samples) {
  const path=samples.get(a.id);
  if (!path || path.topology!==a.topology || !path.coords[a.index]) throw Error('附着路径拓扑改变，请把几何编辑与 binding.rebind 放入同一 batch '+a.id);
  if(!Array.isArray(a.offset)||a.offset.length!==2||!a.offset.every(Number.isFinite))throw Error('附着偏移无效，请执行 binding.rebind '+a.id);
  return path.coords[a.index].map((v,i)=>v+a.offset[i]);
}
const inkPaths=(node,out=[])=>{if (!Array.isArray(node)) return out;if(node[0]==='path'&&node[1].id) out.push(node[1].id);else for (const n of node.slice(2)) inkPaths(n,out);return out;};
function permittedSources(kind,record,index,chosen) {
  const roots=kind==='strand'?[record.target]:record.members.upper;
  const ids=roots.length?roots.flatMap(id=>inkPaths(index.get(id))):[record.aperture];
  const selected=chosen??ids;
  if(!Array.isArray(selected)||!selected.length||new Set(selected).size!==selected.length||selected.some(id=>!ids.includes(id)))throw Error('请使用当前眼睑或发束所属的源路径执行 binding.rebind');
  return selected;
}
export function attachRest(kind,record,index,spaces,sourceIds) {
  if (kind==='strand') {
    const ids=permittedSources(kind,record,index,sourceIds),samples=pathSamples(index,spaces,ids,record.target);
    return {ids,root:anchor(record.root,samples),tip:anchor(record.tip,samples)};
  }
  if (kind!=='eye') throw Error('可重新附着眼睑或发束');
  const ids=permittedSources(kind,record,index,sourceIds), upper=pathSamples(index,spaces,ids,record.aperture);
  const white=pathSamples(index,spaces,[record.aperture],record.aperture);
  return {ids,upper:record.restUpper.map(p=>anchor(p,upper)),closed:record.closedAnchors.map(([x,y,end])=>[anchor([x,y],upper),anchor([x,end],white)])};
}
export function resolveRest(kind,record,index,spaces) {
  const a=record.anchors;
  if (!a) return record;
  const ids=permittedSources(kind,record,index,a.ids);
  const samples=pathSamples(index,spaces,ids,kind==='eye'?record.aperture:record.target);
  if (kind==='strand') return {...record,root:resolve(a.root,samples),tip:resolve(a.tip,samples)};
  const white=pathSamples(index,spaces,[record.aperture],record.aperture);
  return {...record,restUpper:a.upper.map(k=>resolve(k,samples)),closedAnchors:a.closed.map(([k,j])=>[...resolve(k,samples),resolve(j,white)[1]])};
}
