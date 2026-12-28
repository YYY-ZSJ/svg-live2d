import {at} from './geometry.mjs';
import {facesFor} from './skin-topology.mjs';
import {restTolerance} from './skin-shared-edge.mjs';
import {interpolate} from './skin-refinement.mjs';
import {segmentParameter} from './material-transfer.mjs';
import {insertStation} from './retopology-seams.mjs';

const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);

function boundary(skin,root){
  const {vertices,triangles}=skin.mesh,points=vertices.map(p=>at(root,p)),result=[];
  for(const faces of facesFor(triangles).values()){
    if(faces.length!==1)continue;
    const {a,b}=faces[0],p=points[a],q=points[b];
    result.push({a,b,p,q,left:Math.min(p[0],q[0]),right:Math.max(p[0],q[0]),lo:Math.min(p[1],q[1]),hi:Math.max(p[1],q[1])});
  }
  return result.sort((a,b)=>a.left-b.left);
}

function site(e,p){
  if(distance(e.p,p)<=restTolerance)return e.a;
  if(distance(e.q,p)<=restTolerance)return e.b;
  return {from:[e.a,e.b],t:segmentParameter(e.p,e.q,p)};
}

// A shared interval may span several short edges of the other mesh.
// Compare both ends to reject isolated crossings or parallel but separated edges.
function overlap(a,b){
  const s=segmentParameter(a.p,a.q,b.p),t=segmentParameter(a.p,a.q,b.q);
  if(s===t)return;
  const pair=[];
  for(const u of [s,t]){
    const p=interpolate([a.p,a.q],[0,1],[1-u,u]),v=segmentParameter(b.p,b.q,p);
    const q=interpolate([b.p,b.q],[0,1],[1-v,v]);
    if(distance(p,q)>restTolerance)return;
    pair.push([site(a,p),site(b,q)]);
  }
  return pair;
}

function sameSite(a,b){
  if(Number.isInteger(a)||Number.isInteger(b))return a===b;
  return a.from[0]===b.from[0]&&a.from[1]===b.from[1]&&Math.abs(a.t-b.t)<1e-10;
}

function intersections(source,target){
  const sources=new Map(),targets=new Map(),nodes=[];
  function register([a,b]){
    const node=sources.get(a)??targets.get(b);
    if(node){
      if(!sameSite(node.a,a)||!sameSite(node.b,b))throw Error('同一边点对应多个材料位置，请手动指定配对');
      return node;
    }
    if(!Number.isInteger(a)&&!Number.isInteger(b))throw Error('重合区间的端点不明确，请手动指定配对');
    const added={a,b,links:new Set()};
    nodes.push(added);
    if(Number.isInteger(a))sources.set(a,added);
    if(Number.isInteger(b))targets.set(b,added);
    return added;
  }
  let first=0;
  for(const a of source){
    while(first<target.length&&target[first].right<a.left-restTolerance)first++;
    for(let i=first;i<target.length&&target[i].left<=a.right+restTolerance;i++){
      const b=target[i];
      if(b.hi<a.lo-restTolerance||b.lo>a.hi+restTolerance||b.right<a.left-restTolerance)continue;
      const pair=overlap(a,b);
      if(!pair)continue;
      const [u,v]=pair.map(register);
      if(u===v)continue;
      u.links.add(v);v.links.add(u);
    }
  }
  return nodes.filter(n=>n.links.size);
}

function chain(nodes,seed){
  if(!nodes.length)throw Error('两片网格没有重合的静止外边，请检查轮廓与变换');
  const anchor=seed==null?nodes[0]:nodes.find(n=>n.a===seed);
  if(!anchor)throw Error('所选来源点不在重合外边上');
  const component=new Set([anchor]),ends=[];
  for(const node of component){
    if(node.links.size>2)throw Error('共享边有分支，请手动选点');
    if(node.links.size===1)ends.push(node);
    for(const p of node.links)component.add(p);
  }
  if(seed==null&&component.size<nodes.length)throw Error('找到多段重合外边，请在来源网格点选一个起始点');
  const rank=n=>Number.isInteger(n.a)?n.a:Infinity;
  const choices=ends.length?ends:[...component];
  const start=seed!=null&&choices.includes(anchor)?anchor:choices.sort((a,b)=>rank(a)-rank(b))[0];
  const rows=[start];
  let last=null,current=start;
  while(current){
    const next=[...current.links].filter(p=>p!==last).sort((a,b)=>rank(a)-rank(b))[0];
    if(!next)break;
    rows.push(next);if(next===start)break;
    last=current;current=next;
  }
  return rows;
}

export function pairBoundary(a,b,rootA,rootB,seed){
  if(!a?.mesh||!b?.mesh||a.id===b.id)throw Error('请选择两片不同的可编辑网格');
  const rows=chain(intersections(boundary(a,rootA),boundary(b,rootB)),seed),commands=[];
  function resolve(skin,field){
    let mesh;
    const indices=rows.map(row=>{
      const entry=row[field];if(Number.isInteger(entry))return entry;
      mesh??=structuredClone(skin.mesh);
      const p=interpolate(skin.mesh.vertices,entry.from,[1-entry.t,entry.t]);
      return insertStation(mesh,p,true);
    });
    if(mesh)commands.push({op:'skin.retopology',id:skin.id,mesh,maxError:0});
    return indices;
  }
  return {sourceEdge:resolve(a,'a'),targetEdge:resolve(b,'b'),commands};
}
