import {at,invert} from './geometry.mjs';
import {sourceSpaces} from './binding-anchors.mjs';
import {edgeKey,facesFor} from './skin-topology.mjs';

const restTolerance=.001;
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const contains=(node,child)=>node===child||node.slice(2).some(n=>Array.isArray(n)&&contains(n,child));

function checkSide(mesh,edge,id){
  if(!Array.isArray(edge)||edge.length<2||!edge.every(i=>Number.isInteger(i)&&mesh.vertices[i]))throw Error('共享边需要至少两个有效顶点 '+id);
  const closed=edge.at(-1)===edge[0],path=closed?edge.slice(1):edge;
  if(closed&&path.length<3||new Set(path).size!==path.length)throw Error('共享边不得折返或重复经过顶点 '+id);
  const owners=facesFor(mesh.triangles);
  for(let i=1;i<edge.length;i++){
    if(owners.get(edgeKey(edge[i-1],edge[i]))?.length!==1)throw Error('共享边顶点对必须是相邻的外边。拓扑细分后请同时更新两侧顶点 '+id);
  }
}

function checkRest(rule,source,target,sourceFrame,targetFrame){
  for(let i=0;i<rule.sourceEdge.length;i++){
    const a=at(sourceFrame,source.vertices[rule.sourceEdge[i]]),b=at(targetFrame,target.vertices[rule.targetEdge[i]]);
    if(dist(a,b)>restTolerance)throw Error('共享边静止位置不一致，请核对两侧顺序及坐标 '+rule.id+' 第 '+i+' 对顶点');
  }
}

function needsBrowser(node,root){
  if(!Array.isArray(node))return false;
  const [tag,a]=node;
  if(tag==='svg'&&node!==root||/transform\s*:/i.test(a.style??'')||tag==='style'&&node.slice(2).some(t=>typeof t==='string'&&/transform\s*:/i.test(t)))return true;
  return node.slice(2).some(c=>needsBrowser(c,root));
}

export function checkSharedEdges(rig,index,tree){
  const rules=rig.sharedEdges??[];if(!rules.length)return;
  const skins=new Map((rig.skins??[]).map(s=>[s.id,s])),needs=new Map(),pins=new Map();
  const spaces=tree&&!needsBrowser(tree,tree)?sourceSpaces(tree):null;
  const independent=new Set([...(rig.skins??[]).map(s=>s.target),...(rig.curves??[]).map(c=>c.target),
    ...(rig.meshLinks??[]).map(l=>l.target),...(rig.deformers??[]).flatMap(d=>d.targets)]);
  for(const rule of rules){
    const a=skins.get(rule.source),b=skins.get(rule.target);
    if(!a?.mesh||!b?.mesh||a===b)throw Error('共享边需要两个不同的可编辑主网格 '+rule.id);
    if((rig.curves??[]).some(c=>[a.target,b.target].includes(c.target)))throw Error('自动曲线面请使用发束截面绑定；共享边需要显式网格索引 '+rule.id);
    if(!Number.isFinite(rule.radius??0)||(rule.radius??0)<0)throw Error('共享边的材料影响半径必须非负 '+rule.id);
    if(contains(index.get(a.target),index.get(b.target)))throw Error('共享两侧需要独立的 SVG 绘图 '+rule.id);
    const below=b.target;
    for(const target of independent)if(target!==below&&contains(index.get(below),index.get(target)))throw Error('受约束的非线性表面不可包含独立绘图 '+target);
    checkSide(a.mesh,rule.sourceEdge,rule.id);checkSide(b.mesh,rule.targetEdge,rule.id);
    if(rule.sourceEdge.length!==rule.targetEdge.length)throw Error('共享边两侧需有相同数量的材料截点，请先细分较稀疏处 '+rule.id);
    if(spaces)checkRest(rule,a.mesh,b.mesh,spaces.get(a.target).local,spaces.get(b.target).local);
    for(const [i,target] of rule.targetEdge.entries()){
      const key=b.id+'/'+target,donor=a.id+'/'+rule.sourceEdge[i];
      if(pins.has(key)&&pins.get(key)!==donor)throw Error('同一边点指向两个不同来源 '+key);
      pins.set(key,donor);
    }
    const parents=needs.get(b.id)??[];parents.push(a.id);needs.set(b.id,parents);
  }
  const done=new Set(),pending=new Set();
  function visit(id){
    if(done.has(id))return;if(pending.has(id))throw Error('共享边控制关系形成循环 '+id);
    pending.add(id);(needs.get(id)??[]).forEach(visit);pending.delete(id);done.add(id);
  }
  needs.forEach((_,id)=>visit(id));
}

function nearestSegment(p,points){
  let result={distance:Infinity};
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],dx=b[0]-a[0],dy=b[1]-a[1],n=dx*dx+dy*dy;
    const u=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/n));
    const distance=dist(p,[a[0]+u*dx,a[1]+u*dy]);if(distance<result.distance)result={distance,j:i-1,u};
  }
  return result;
}

// Neighbour influence is bound once in receiver material coordinates; edge pins are exact.
export function bindSharedEdges(rig,records){
  const skins=new Map((rig.skins??[]).map(s=>[s.id,records.get(s.target)]));
  for(const rule of rig.sharedEdges??[]){
    const a=skins.get(rule.source),b=skins.get(rule.target),mesh=b.skin.mesh;
    checkRest(rule,a.skin.mesh,mesh,a.root,b.root);
    const pts=rule.targetEdge.map(i=>mesh.vertices[i]),pins=new Set(rule.targetEdge),neighbours=[];
    if(rule.radius>0)mesh.vertices.forEach((p,i)=>{
      if(pins.has(i))return;
      const {distance,j,u}=nearestSegment(p,pts),k=1-distance/rule.radius;
      if(k>0)neighbours.push({i,j,u,weight:k*k*(3-2*k)});
    });
    a.donatesEdge=true;(b.sharedEdges??=[]).push({rule,source:a,neighbours});
  }
}

export function placeSharedEdges(positions,edges,sourceScreens,base,report){
  const back=invert(base),pins=new Map(),sums=new Map();
  for(const {rule,source,neighbours} of edges){
    const wanted=rule.sourceEdge.map(i=>sourceScreens.get(source)[i]);
    const deltas=rule.targetEdge.map((i,j)=>{
      const q=at(back,wanted[j]);pins.set(i,q);return [q[0]-positions[i][0],q[1]-positions[i][1]];
    });
    for(const {i,j,u,weight} of neighbours){
      const out=sums.get(i)??[0,0,0];
      for(const a of [0,1])out[a]+=weight*((1-u)*deltas[j][a]+u*deltas[j+1][a]);
      out[2]+=weight;sums.set(i,out);
    }
    report[rule.id]={stations:wanted.length,segments:wanted.length-1,
      initialGapPx:Math.max(...rule.targetEdge.map((i,j)=>dist(at(base,positions[i]),wanted[j]))),
      finalGapPx:Math.max(...rule.targetEdge.map((i,j)=>dist(at(base,pins.get(i)),wanted[j])))};
  }
  return positions.map((p,i)=>{
    if(pins.has(i))return pins.get(i);
    const s=sums.get(i);if(!s)return p;
    const divisor=Math.max(1,s[2]);return [p[0]+s[0]/divisor,p[1]+s[1]/divisor];
  });
}
