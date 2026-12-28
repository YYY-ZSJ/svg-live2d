import {edgeKey} from './skin-topology.mjs';
import {interpolate,interpolateWeights,refinePositions} from './skin-refinement.mjs';

// A triangle crossing the edge of a parent cage is no longer affine. Add shared
// samples in child material space before projecting into the parent. Keep topology
// fixed for the entire Deform timeline and bound the number of added keys.
const faceBudget=1024,edgeGoal=16,maxRounds=3;
const half=[.5,.5];

export function refineNested(skin,screenPoints){
  const {mesh}=skin,vertices=[...mesh.vertices],refinements=[];
  const vertexWeights=skin.vertexWeights&&[...skin.vertexWeights];
  let triangles=mesh.triangles,longest=0;
  for(const face of triangles)for(let k=0;k<3;k++){
    const a=screenPoints[face[k]],b=screenPoints[face[(k+1)%3]];
    longest=Math.max(longest,Math.hypot(a[0]-b[0],a[1]-b[1]));
  }
  for(let round=0;round<maxRounds&&longest>edgeGoal&&triangles.length*4<=faceBudget;round++){
    const ids=new Map();
    function middle(a,b){
      const key=edgeKey(a,b);
      if(ids.has(key))return ids.get(key);
      const vertex=vertices.length,from=[a,b];
      vertices.push(interpolate(vertices,from,half));
      if(vertexWeights)vertexWeights.push(interpolateWeights(vertexWeights,from,half));
      refinements.push({vertex,from,weights:half});
      ids.set(key,vertex);
      return vertex;
    }
    triangles=triangles.flatMap(([a,b,c])=>{
      const i=middle(a,b),j=middle(b,c),k=middle(c,a);
      return [[a,i,k],[i,b,j],[k,j,c],[i,j,k]];
    });
    longest/=2;
  }
  const refined={vertices,triangles,refinements};
  return {skin:{mesh:refined,weights:skin.weights,vertexWeights},
    vertices:refinePositions(refined,[...screenPoints]),splits:refinements.map(r=>r.from)};
}
