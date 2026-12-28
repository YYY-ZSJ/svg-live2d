import {originalFaces} from './refinement-faces.mjs';
import {normalizedWeights,lockedAt,vertexWeights} from './skin-weights.mjs';
import {transferInfluences} from './skin-influences.mjs';

export function interpolate(points,indices,weights){
  const out=[0,0];for(const [i,id] of indices.entries()){out[0]+=points[id][0]*weights[i];out[1]+=points[id][1]*weights[i];}
  return out;
}
export function checkRefinements(mesh){
  let previous=-1;
  for(const r of mesh.refinements??[]){
    if(!Number.isInteger(r.vertex)||r.vertex<=previous||r.vertex>=mesh.vertices.length||!Array.isArray(r.from)||![2,3].includes(r.from.length)||
        new Set(r.from).size!==r.from.length||r.from.some(v=>!Number.isInteger(v)||v<0||v>=r.vertex)||
        !Array.isArray(r.weights)||r.weights.length!==r.from.length||r.weights.some(w=>!Number.isFinite(w)||w<=0)||
        Math.abs(r.weights.reduce((a,b)=>a+b,0)-1)>1e-9)throw Error('细分顶点的材质插值关系无效');
    const q=interpolate(mesh.vertices,r.from,r.weights),p=mesh.vertices[r.vertex];
    if(Math.hypot(q[0]-p[0],q[1]-p[1])>1e-7*Math.max(1,...p.map(Math.abs)))throw Error('细分顶点偏离静止材质坐标，请释放此顶点后编辑');
    previous=r.vertex;
  }
}
export function refinePositions(mesh,output){
  for(const r of mesh.refinements??[])output[r.vertex]=interpolate(output,r.from,r.weights);
  return output;
}

export function interpolateWeights(rows,from,weights){
  const row=new Map();
  from.forEach((id,i)=>{
    for(const [bone,w] of Object.entries(normalizedWeights(rows[id])))row.set(bone,(row.get(bone)??0)+weights[i]*w);
  });
  return Object.fromEntries(row);
}

export function splitData(skin,triangles,from,weights){
  const old=skin.mesh,vertex=old.vertices.length,mesh={...old,triangles,vertices:[...old.vertices,interpolate(old.vertices,from,weights)],
    refinements:[...(old.refinements??[]),{vertex,from:[...from],weights:[...weights]}]};
  const out={...skin,mesh};
  if(skin.vertexWeights)out.vertexWeights=[...skin.vertexWeights,interpolateWeights(skin.vertexWeights,from,weights)];
  if(skin.bindOffsets){
    const extra=transferInfluences(skin,skin.bindOffsets,{rows:[{from,weights}]});
    out.bindOffsets=[...skin.bindOffsets,...extra];
  }
  if(skin.weightLocks){
    out.weightLocks={...skin.weightLocks};
    for(const [bone,lock] of Object.entries(skin.weightLocks))if(lock!==true&&from.every(id=>lockedAt(skin,bone,id)))out.weightLocks[bone]=[...lock,vertex];
  }
  return out;
}
export function splitForm(form,from,weights){
  if(!form.keys.some(k=>k.value.offsets))return form;
  return {...form,keys:form.keys.map(k=>k.value.offsets?{...k,value:{...k.value,offsets:[...k.value.offsets,interpolate(k.value.offsets,from,weights)]}}:k)};
}
const samePoint=(p,q)=>p?.[0]===q?.[0]&&p?.[1]===q?.[1];
function sameWeights(a,b){
  const x=normalizedWeights(a),y=normalizedWeights(b);
  return Object.keys(x).length===Object.keys(y).length&&Object.keys(x).every(k=>Math.abs(x[k]-(y[k]??0))<1e-12);
}
// An explicit material edit to a contributing vertex makes the affected subdivision independent.
export function releaseChanged(skin,before,changedOffsets=[]){
  const rules=skin.mesh?.refinements;if(!rules?.length)return skin;
  const touched=new Set(),kept=[];
  for(const r of rules){
    const changed=[r.vertex,...r.from].some(i=>touched.has(i)||!samePoint(skin.mesh.vertices[i],before.mesh?.vertices[i])||
      !sameWeights(vertexWeights(skin,i),vertexWeights(before,i))||changedOffsets.some(([a,b])=>!samePoint(a?.[i]??[0,0],b?.[i]??[0,0])));
    if(changed)touched.add(r.vertex);else kept.push(r);
  }
  return kept.length===rules.length?skin:{...skin,mesh:{...skin.mesh,refinements:kept}};
}
export function offsetChanges(before,after){
  const gather=f=>new Map((f?.keys??[]).map(k=>[k.at.join(','),k.value.offsets]));
  const a=gather(before),b=gather(after);
  return [...new Set([...a.keys(),...b.keys()])].filter(k=>a.get(k)||b.get(k)).map(k=>[a.get(k),b.get(k)]);
}

// A purely interpolated subdivision has exactly the parent's affine paint.
// Restore only intact neighbouring faces in their original draw order.
function splitGroups(faces,{vertex:v,from}){
  const hits=faces.flatMap((f,i)=>f.t.includes(v)?[i]:[]);
  if(from.length===3){
    if(hits.length!==3||!hits.every((i,j)=>i===hits[0]+j&&faces[i].t[0]===from[j]&&
      faces[i].t[1]===from[(j+1)%3]&&faces[i].t[2]===v))return [];
    return [{at:hits[0],count:3,t:from}];
  }
  const groups=[];
  for(let i=0;i<hits.length;i+=2){
    const k=hits[i];
    if(hits[i+1]!==k+1)return [];
    const [a,b,c]=faces[k].t,[d,e,f]=faces[k+1].t;
    if(b!==v||d!==v||c!==f||a===e||!from.includes(a)||!from.includes(e))return [];
    groups.push({at:k,count:2,t:[a,e,c]});
  }
  return groups;
}

// Several independent cuts of one source edge identify an overlay. Keep
// earlier support points (including welds) as its original paint corners.
function lastOverlay(mesh){
  let last=-1;
  for(const {from} of mesh.refinements)for(const i of from)last=Math.max(last,i);
  const start=mesh.refinements.findIndex(r=>r.vertex>last);
  if(start<=0)return;
  const rules=mesh.refinements.slice(start),edges=new Set();
  for(const {from} of rules){
    if(from.length!==2)continue;
    const edge=Math.min(...from)+','+Math.max(...from);
    if(edges.has(edge)){
      const faces=originalFaces({...mesh,refinements:rules});
      if(faces)return {faces,rules};
      return;
    }
    edges.add(edge);
  }
}

export function paintRefinements(mesh){
  if(!mesh.refinements?.length)return;
  const whole=originalFaces(mesh),overlay=whole&&lastOverlay(mesh);
  const faces=overlay?.faces??whole??mesh.triangles.map((t,i)=>({t,i})),rules=overlay?.rules??(whole?mesh.refinements:[]);
  if(!whole)for(const rule of mesh.refinements.toReversed()){
    const groups=splitGroups(faces,rule);
    if(!groups.length)continue;
    for(const {at,count,t} of groups.toReversed())faces.splice(at,count,{t,i:faces[at].i});
    rules.push(rule);
  }
  if(!rules.length)return;
  // A post-skin deformation or an independent weld can move the inserted point.
  function applies(points){
    return rules.every(({vertex,from,weights})=>samePoint(points[vertex],interpolate(points,from,weights)));
  }
  return {faces,applies};
}
