import {normalizedWeights,vertexWeights} from './skin-weights.mjs';
import {interpolateWeights} from './skin-refinement.mjs';

// Studio evaluates derived vertices after skinning. Spine skins each vertex
// independently. For bone b, an edge or face share a_j contributes a_j*w_jb
// to its new weight, and that same share divided by the new weight to its point.
export function spineRefinements(skin){
  const rules=skin.mesh.refinements;
  if(!rules?.length)return;
  const rows=skin.mesh.vertices.map((_,i)=>normalizedWeights(vertexWeights(skin,i)));
  const steps=[];
  for(const {vertex,from,weights} of rules){
    const blended=interpolateWeights(rows,from,weights);
    rows[vertex]=blended;
    const bones=Object.entries(blended).map(([bone,total])=>{
      const terms=[];
      from.forEach((i,j)=>{
        const share=Object.hasOwn(rows[i],bone)?rows[i][bone]:0;
        if(share>0)terms.push([i,weights[j]*share/total]);
      });
      return {bone,terms};
    });
    steps.push({vertex,bones});
  }
  return {rows,steps};
}

// The same linear combination applies to bind points and to each Deform key.
// Process the rules in creation order, before any perimeter reordering.
export function bonePoints(refinements,values,bind){
  const derived=[];
  function point(i,bone){
    if(derived[i])return derived[i].get(bone);
    const [x,y,extra]=values[i],[dx,dy]=(bind?.[i]??extra)?.[bone]??[0,0];
    return [x+dx,y+dy];
  }
  for(const {vertex,bones} of refinements?.steps??[]){
    const row=new Map();
    for(const {bone,terms} of bones){
      let x=0,y=0;
      for(const [i,share] of terms){
        const [u,v]=point(i,bone);
        x+=share*u;y+=share*v;
      }
      row.set(bone,[x,y]);
    }
    derived[vertex]=row;
  }
  return point;
}
