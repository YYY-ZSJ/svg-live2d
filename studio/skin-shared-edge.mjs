import {at,invert} from './geometry.mjs';
import {sourceSpaces} from './binding-anchors.mjs';
import {joinGlue,edgeFalloff,edgePositions,stationAmount} from './skin-glue.mjs';
import {edgeKey,facesFor} from './skin-topology.mjs';

export const restTolerance=.001;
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
  const leaders=new Map();
  function leader(id){
    let root=id;
    while(leaders.has(root))root=leaders.get(root);
    return root;
  }
  for(const rule of rules)if(rule.mode==='both'){
    const a=leader(rule.source),b=leader(rule.target);
    if(a!==b)leaders.set(b,a);
  }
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
    if(rule.parameter!=null&&!Object.hasOwn(rig.parameters,rule.parameter))throw Error('未找到贴合参数 '+rule.parameter);
    const valid=v=>Number.isFinite(v)&&v>=0&&v<=1;
    if(!valid(rule.strength??1)||rule.weights!=null&&(!Array.isArray(rule.weights)||rule.weights.length!==rule.targetEdge.length||!rule.weights.every(valid)))
      throw Error('贴合强度和各截点权重需在 0 到 1 之间 '+rule.id);
    if(rule.mode!=null&&!['follow','both'].includes(rule.mode))throw Error('胶合方式需要 follow 或 both');
    for(const [field,size] of [['sourceWeights',rule.sourceEdge.length],['targetWeights',rule.targetEdge.length],
      ['minimums',rule.targetEdge.length],['sourceInfluence',a.mesh.vertices.length],['targetInfluence',b.mesh.vertices.length]]){
      const values=rule[field];
      if(values!=null&&(!Array.isArray(values)||values.length!==size||!values.every(valid)))throw Error('胶合权重数量或范围不符 '+field);
    }
    if(rule.sourceRadius!=null&&(!Number.isFinite(rule.sourceRadius)||rule.sourceRadius<0))throw Error('来源影响半径必须非负');
    if(rule.mode==='both'){
      if(contains(index.get(b.target),index.get(a.target)))throw Error('双侧胶合需要独立的表面');
      for(const target of independent)if(target!==a.target&&contains(index.get(a.target),index.get(target)))
        throw Error('胶合来源面不可包含其他独立控制对象 '+target);
    }
    if(rule.minimums?.some((v,j)=>v>(rule.weights?.[j]??1)))throw Error('松开时的保留权重不能高于贴合权重');
    if(spaces)checkRest(rule,a.mesh,b.mesh,spaces.get(a.target).local,spaces.get(b.target).local);
    if(rule.mode==='both')continue;
    for(const [i,target] of rule.targetEdge.entries()){
      const key=b.id+'/'+target,donor=a.id+'/'+rule.sourceEdge[i];
      if(pins.has(key)&&pins.get(key)!==donor)throw Error('同一边点指向两个不同来源 '+key);
      pins.set(key,donor);
    }
    const parents=needs.get(leader(b.id))??[];parents.push(leader(a.id));needs.set(leader(b.id),parents);
  }
  const done=new Set(),pending=new Set();
  function visit(id){
    if(done.has(id))return;if(pending.has(id))throw Error('共享边控制关系形成循环 '+id);
    pending.add(id);(needs.get(id)??[]).forEach(visit);pending.delete(id);done.add(id);
  }
  needs.forEach((_,id)=>visit(id));
}

// 共边本身由目标点控制。画师单独涂过周围影响的点也应服从独立笔迹。
// 只在绑定时筛一次，让普通网格的逐帧开销保持不变。
function seamSupport(skin,rules){
  const pins=new Set(skin.foldGuard?.pins),paint=[];
  for(const rule of rules){
    const side=rule.target===skin.id?'target':rule.source===skin.id&&rule.mode==='both'?'source':null;
    if(!side)continue;
    for(const i of rule[side+'Edge'])pins.add(i);
    const values=rule[side+'Influence'];
    if(values)paint.push(values);
  }
  const refinements=skin.mesh.refinements.filter(({vertex,from,weights})=>!pins.has(vertex)&&paint.every(values=>{
    const inherited=from.reduce((n,index,i)=>n+values[index]*weights[i],0);
    return Math.abs(values[vertex]-inherited)<1e-12;
  }));
  return refinements.length?{refinements}:undefined;
}

// Neighbour influence is bound once in receiver material coordinates; edge pins are exact.
export function bindSharedEdges(rig,records){
  const skins=new Map((rig.skins??[]).map(s=>[s.id,records.get(s.target)]));
  for(const rule of rig.sharedEdges??[]){
    const a=skins.get(rule.source),b=skins.get(rule.target),mesh=b.skin.mesh;
    checkRest(rule,a.skin.mesh,mesh,a.root,b.root);
    const neighbours=edgeFalloff(mesh,rule.targetEdge,rule.radius,rule.targetInfluence);
    if(rule.mode==='both'){
      const own=edgeFalloff(a.skin.mesh,rule.sourceEdge,rule.sourceRadius??rule.radius,rule.sourceInfluence);
      joinGlue(a,b,rule,own,neighbours);continue;
    }
    a.donatesEdge=true;(b.sharedEdges??=[]).push({rule,source:a,neighbours});
  }
  if(rig.sharedEdges?.length)for(const r of skins.values()){
    if(!(r?.glue||r?.sharedEdges)||!r.skin.mesh.refinements?.length)continue;
    r.seamSupport=seamSupport(r.skin,rig.sharedEdges);
    for(const edge of r.sharedEdges??[])edge.support=r.seamSupport;
  }
}

export function placeSharedEdges(positions,edges,sourceScreens,base,report,pose={}){
  const back=invert(base),sides=[];
  for(const {rule,source,neighbours} of edges){
    const wanted=rule.sourceEdge.map(i=>sourceScreens.get(source)[i]);
    const goals=rule.targetEdge.map((i,j)=>{
      const goal=at(back,wanted[j]),p=positions[i],mix=stationAmount(rule,j,pose);
      return mix===1?goal:p.map((v,k)=>v+mix*(goal[k]-v));
    });
    sides.push({edge:rule.targetEdge,neighbours,goals});
    report[rule.id]={stations:wanted.length,segments:wanted.length-1,
      initialGapPx:Math.max(...rule.targetEdge.map((i,j)=>dist(at(base,positions[i]),wanted[j]))),
      finalGapPx:Math.max(...goals.map((p,j)=>dist(at(base,p),wanted[j])))};
  }
  return edgePositions(positions,sides,edges[0]?.support);
}
