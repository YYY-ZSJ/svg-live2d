import {signedArea} from './keyforms.mjs';
import {foldAreaTolerance} from './skin-surface.mjs';
import {interpolate,splitData,splitForm} from './skin-refinement.mjs';
import {extendSkin} from './skin-extend.mjs';

const centroid=[1/3,1/3,1/3];
const area=(vertices,t)=>signedArea(t.map(i=>vertices[i]));
export const edgeKey=(a,b)=>a<b?a+','+b:b+','+a;
export function facesFor(triangles){
  const owners=new Map();
  triangles.forEach((tri,index)=>tri.forEach((a,i)=>{
    const b=tri[(i+1)%3],key=edgeKey(a,b),list=owners.get(key)??[];list.push({index,a,b,c:tri[(i+2)%3]});owners.set(key,list);
  }));return owners;
}
function requireFace(mesh,id){if(!Number.isInteger(id)||!mesh.triangles[id])throw Error('找不到要编辑的三角形');}
function requireEdge(mesh,edge){
  if(!Array.isArray(edge)||edge.length!==2||edge.some(i=>!Number.isInteger(i)||!mesh.vertices[i])||edge[0]===edge[1])throw Error('需要两个有效的边端点');
  const owners=facesFor(mesh.triangles),faces=owners.get(edgeKey(...edge));
  if(!faces)throw Error('这个顶点对不是网格边');return {owners,faces};
}
function flipCandidate(mesh,owners,edge){
  const faces=owners.get(edge);if(faces?.length!==2)return null;
  const [left,right]=faces;
  if(owners.has(edgeKey(left.c,right.c)))return null;
  const replacement=[[left.c,right.c,left.b],[right.c,left.c,left.a]];
  if(replacement.some(t=>area(mesh.vertices,t)<=foldAreaTolerance))return null;
  return {indices:[left.index,right.index],replacement};
}
function flipped(triangles,{indices,replacement}){
  const out=[...triangles];indices.forEach((idx,i)=>{out[idx]=replacement[i];});return out;
}

export function foldedFaces(mesh,posed,folds){
  return folds.map(index=>{
    const tri=mesh.triangles[index];return {index,vertices:tri,restCenter:interpolate(mesh.vertices,tri,centroid),
      posedCenter:interpolate(posed,tri,centroid),areaRatio:area(posed,tri)/area(mesh.vertices,tri)};
  });
}
function repair(mesh,posed){
  if(!Array.isArray(posed)||posed.length!==mesh.vertices.length||posed.some(p=>!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite)))
    throw Error('翻折修复需要本姿态完整的局部网格顶点');
  let triangles=mesh.triangles;
  for(;;){
    const folds=triangles.flatMap((t,i)=>area(posed,t)<=foldAreaTolerance?[i]:[]);
    if(!folds.length)break;
    const owners=facesFor(triangles),seen=new Set();let best=null;
    for(const fi of folds)for(const [j,a] of triangles[fi].entries()){
      const edge=edgeKey(a,triangles[fi][(j+1)%3]);if(seen.has(edge))continue;seen.add(edge);
      const candidate=flipCandidate({...mesh,triangles},owners,edge);if(!candidate)continue;
      const areas=candidate.replacement.map(t=>area(posed,t));
      if(areas.some(v=>v<=foldAreaTolerance))continue;
      const score=Math.min(...areas.map((v,i)=>v/area(mesh.vertices,candidate.replacement[i])));
      if(!best||score>best.score)best={...candidate,score};
    }
    if(!best)break;
    triangles=flipped(triangles,best);
  }
  if(triangles===mesh.triangles)throw Error('该姿态没有可由凸四边形换边修复的翻折，请检查姿态、权重或关键形');
  return triangles;
}

export function editTopology(skin,cmd,forms){
  const mesh=skin?.mesh;if(!mesh)throw Error('拓扑编辑需要主网格蒙皮');
  if(cmd.action==='extend')return extendSkin(skin,cmd.bounds,facesFor(mesh.triangles),forms);
  let triangles=mesh.triangles,from,weights;
  if(cmd.action==='splitFace'){
    requireFace(mesh,cmd.triangle);from=triangles[cmd.triangle];weights=cmd.weights??centroid;
    if(!Array.isArray(weights)||weights.length!==3||weights.some(w=>!Number.isFinite(w)||w<=0)||Math.abs(weights.reduce((a,b)=>a+b)-1)>1e-9)
      throw Error('面内细分需要三个正的重心坐标，总和为一');
    const n=mesh.vertices.length;
    triangles=triangles.flatMap((t,i)=>i===cmd.triangle?t.map((a,j)=>[a,t[(j+1)%3],n]):[t]);
  }else if(cmd.action==='splitEdge'){
    const {faces}=requireEdge(mesh,cmd.edge),t=cmd.t??.5;
    if(!Number.isFinite(t)||t<=0||t>=1)throw Error('边细分位置必须在两个端点之间');
    const adjacent=new Map(faces.map(f=>[f.index,f])),n=mesh.vertices.length;from=cmd.edge;weights=[1-t,t];
    triangles=triangles.flatMap((tri,i)=>{const f=adjacent.get(i);return f?[[f.a,n,f.c],[n,f.b,f.c]]:[tri];});
  }else if(cmd.action==='flip'){
    const {owners}=requireEdge(mesh,cmd.edge),candidate=flipCandidate(mesh,owners,edgeKey(...cmd.edge));
    if(!candidate)throw Error('换边需要两个相邻三角形组成凸四边形，并且新对角线可用');
    triangles=flipped(triangles,candidate);
  }else if(cmd.action==='moveFace'){
    requireFace(mesh,cmd.triangle);requireFace(mesh,cmd.to);
    triangles=[...triangles];const [tri]=triangles.splice(cmd.triangle,1);triangles.splice(cmd.to,0,tri);
  }else if(cmd.action==='repair')triangles=repair(mesh,cmd.posed);
  else if(cmd.action==='release'){
    const rules=mesh.refinements??[];
    if(!rules.some(r=>r.vertex===cmd.vertex))throw Error('该顶点没有细分插值关系');
    return {skin:{...skin,mesh:{...mesh,refinements:rules.filter(r=>r.vertex!==cmd.vertex)}},forms};
  }else throw Error('未知的网格拓扑操作');
  if(!from)return {skin:{...skin,mesh:{...mesh,triangles}},forms};
  return {skin:splitData(skin,triangles,from,weights),forms:forms.map(f=>f.target===skin.target?splitForm(f,from,weights):f)};
}
