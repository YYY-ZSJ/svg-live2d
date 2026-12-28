import {signedArea,minimumFaceArea} from './keyforms.mjs';

const unique=ids=>[...new Set(ids)].sort((a,b)=>a-b);

// A complete oriented triangulation has no unpaired interior edges. Each
// remaining edge must lie on one of the three sides of the original face.
function complete(group,vertices,roots){
  const {t,edges,area}=group;
  for(const [a,b] of edges.values())if(unique([...roots[a],...roots[b]]).length>2)return false;
  const parent=signedArea(t.map(i=>vertices[i]));
  if(Math.abs(parent)<=minimumFaceArea||Math.abs(Math.abs(parent)-area)>area*1e-9)return false;
  if(parent<0)[t[1],t[2]]=[t[2],t[1]];
  return true;
}

export function originalFaces({vertices,triangles,refinements}){
  const roots=vertices.map((p,i)=>[i]);
  for(const {vertex,from} of refinements){
    const ids=unique(from.flatMap(i=>roots[i]));
    if(ids.length>3)return;
    roots[vertex]=ids;
  }
  const groups=new Map();
  let current;
  for(const [i,t] of triangles.entries()){
    const ids=unique(t.flatMap(j=>roots[j]));
    if(ids.length!==3)return;
    const key=ids.join(',');
    if(!groups.has(key)){
      current={t:ids,i,area:0,edges:new Map()};
      groups.set(key,current);
    }
    if(groups.get(key)!==current)return; // Interleaved draw order is deliberate.
    current.area+=signedArea(t.map(j=>vertices[j]));
    for(let j=0;j<3;j++){
      const a=t[j],b=t[(j+1)%3];
      if(!current.edges.delete(b+','+a))current.edges.set(a+','+b,[a,b]);
    }
  }
  if(groups.size>=triangles.length)return;
  const faces=[];
  for(const g of groups.values()){
    if(!complete(g,vertices,roots))return;
    faces.push({t:g.t,i:g.i});
  }
  return faces;
}
