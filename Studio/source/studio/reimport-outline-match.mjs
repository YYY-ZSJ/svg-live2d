import {at} from './geometry.mjs';
import {outlineTopology} from './outline-forms.mjs';

// Match whole segments in drawing coordinates. S/T have explicit reflected
// handles after parsing. H/V and Z are straight edges, even when reversed.
const tolerance=1e-7;
const near=(a,b)=>a.every((v,i)=>Math.abs(v-b[i])<=
  Math.min(tolerance,32*Number.EPSILON*Math.max(1,Math.abs(v),Math.abs(b[i]))));
function trace(path,matrix){
  const topology=outlineTopology(path);
  return path.map((s,i)=>{
    const r={type:topology[i],end:at(matrix,s.end)};
    for(const role of ['c1','c2','q'])if(s[role])r[role]=at(matrix,s[role]);
    if(s.arc)r.arc=s.arc;
    return r;
  });
}
function handles(a,b,reverse){
  if(a.q)return near(a.q,b.q);
  if(a.c1)return near(a.c1,reverse?b.c2:b.c1)&&near(a.c2,reverse?b.c1:b.c2);
  return true;
}
function unchanged(a,b,sameAxes){
  return a.type===b.type&&near(a.end,b.end)&&handles(a,b,false)&&
    (!a.arc||sameAxes&&a.arc.every((x,i)=>x===b.arc[i]));
}
const edge=s=>s.type==='Z'?'L':s.type;
const closed=path=>path.at(-1).type==='Z'&&path.slice(1,-1).every(s=>['C','L','Q'].includes(s.type));

// Each vertex owns the endpoint written by that command. The edge starting
// there belongs to the next command. In reverse it belongs to the prior edge.
function ring(a,b,n){
  let result;
  for(const direction of [1,-1]){
    const vertex=(start,i)=>(start+direction*i+n)%n;
    const segment=(start,i)=>vertex(start,direction>0?i:i+1)+1;
    function matches(start,i){
      const x=a[i+1],y=b[segment(start,i)];
      return edge(x)===edge(y)&&near(a[i].end,b[vertex(start,i)].end)&&handles(x,y,direction<0);
    }
    let start;
    for(let j=0;j<n;j++){
      if(!matches(j,0)||!matches(j,n-1))continue;
      // Require a unique seam signature. Repeated motifs stay linear in cost.
      if(start!==undefined)return null;
      start=j;
    }
    if(start===undefined)continue;
    let i=1;
    while(i<n&&matches(start,i))i++;
    if(i!==n)continue;
    if(result)return null;
    result=([k,role])=>{
      if(role==='end'){
        const to=vertex(start,k);
        // With the zero closing edge omitted, the two ends of the seam
        // are distinct animatable addresses. Never join or split them.
        if(n===a.length-2&&(!k||k===n||!to))return null;
        return [to,role];
      }
      const next=direction===1||role==='q'?role:role==='c1'?'c2':'c1';
      return [segment(start,k-1),next];
    };
  }
  return result;
}

export function matchOutline(old,fresh,before,after){
  if(old.length!==fresh.length)return;
  const a=trace(old,before),b=trace(fresh,after);
  const sameAxes=before.slice(0,4).every((v,i)=>v===after[i]);
  if(a.every((s,i)=>unchanged(s,b[i],sameAxes)))return ref=>ref;
  if(!closed(a)||!closed(b))return;
  const full=ring(a,b,a.length-1);
  if(full!==undefined)return full;
  const zero=path=>path[0].end.every((v,i)=>v===path.at(-2).end[i]);
  if(zero(old)&&zero(fresh))return ring(a,b,a.length-2);
}
