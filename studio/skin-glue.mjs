import {solveJunctions} from './glue-junctions.mjs';
import {at,invert} from './geometry.mjs';
import {cageMotion} from './skin-surface.mjs';
import {refinePositions} from './skin-refinement.mjs';

const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
function nearestSegment(p,points){
  let result={distance:Infinity};
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],dx=b[0]-a[0],dy=b[1]-a[1],n=dx*dx+dy*dy;
    const u=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/n));
    const distance=dist(p,[a[0]+u*dx,a[1]+u*dy]);if(distance<result.distance)result={distance,j:i-1,u};
  }
  return result;
}

export function stationAmount(rule,j,pose){
  const drive=rule.parameter?Math.max(0,Math.min(1,pose[rule.parameter]??0)):1;
  const low=rule.minimums?.[j]??0,high=rule.weights?.[j]??1;
  return (rule.strength??1)*(low+(high-low)*drive);
}

export function edgeFalloff(mesh,edge,radius,influence){
  const points=edge.map(i=>mesh.vertices[i]),pins=new Set(edge),neighbours=[];
  if(radius>0)mesh.vertices.forEach((p,i)=>{
    if(pins.has(i))return;
    const {distance,j,u}=nearestSegment(p,points),k=1-distance/radius;
    if(k>0)neighbours.push({i,j,u,weight:k*k*(3-2*k)*(influence?.[i]??1)});
  });
  return neighbours;
}

// Keep all edge pins exact. Multiple nearby seams share the surrounding material.
export function edgePositions(positions,sides,support){
  const pins=new Map(),sums=new Map();
  for(const {edge,neighbours,goals} of sides){
    const deltas=edge.map((i,j)=>{
      const q=goals[j];pins.set(i,q);return [q[0]-positions[i][0],q[1]-positions[i][1]];
    });
    for(const {i,j,u,weight} of neighbours){
      const out=sums.get(i)??[0,0,0];
      for(const a of [0,1])out[a]+=weight*((1-u)*deltas[j][a]+u*deltas[j+1][a]);
      out[2]+=weight;sums.set(i,out);
    }
  }
  const drawn=positions.map((p,i)=>{
    if(pins.has(i))return pins.get(i);
    const s=sums.get(i);if(!s)return p;
    const divisor=Math.max(1,s[2]);return [p[0]+s[0]/divisor,p[1]+s[1]/divisor];
  });
  // 胶合的邻域衰减并非线性。保形补点须在原面移动后取插值。
  return support?refinePositions(support,drawn):drawn;
}

export function joinGlue(a,b,rule,own,neighbours){
  const x=a.glue??={members:[a],edges:[]},y=b.glue??={members:[b],edges:[]};
  const [group,other]=x.members.length>=y.members.length?[x,y]:[y,x];
  if(group!==other){
    for(const r of other.members){group.members.push(r);r.glue=group;}
    for(const e of other.edges)group.edges.push(e);
  }
  group.edges.push({a,b,rule,own,neighbours});
}

function constraints(edges,states,pose){
  const list=[];
  for(const {a,b,rule,own,neighbours} of edges){
    const source=states.get(a),target=states.get(b);
    source.sides.push({edge:rule.sourceEdge,neighbours:own});
    target.sides.push({edge:rule.targetEdge,neighbours});
    for(let j=0;j<rule.sourceEdge.length;j++){
      const i=rule.sourceEdge[j],k=rule.targetEdge[j],p=source.points[i],q=target.points[k];
      const wa=rule.sourceWeights?.[j]??.5,wb=rule.targetWeights?.[j]??.5,total=wa+wb;
      const amount=total?stationAmount(rule,j,pose):0,residual=1-amount;
      list.push({p,q,id:rule.id,station:j,amount,initial:dist(p,q),a:total?wb/total:0,b:total?wa/total:0,
        dx:(q[0]-p[0])*residual,dy:(q[1]-p[1])*residual});
    }
  }
  return list;
}

function project(list,checkShared){
  const used=checkShared?new Map():null,junctions=[];
  if(checkShared)for(const c of list){
    if(!c.amount)continue;
    for(const point of [c.p,c.q]){
      const first=used.get(point);
      if(first)first.shared=c.shared=true;
      else used.set(point,c);
    }
  }
  for(const c of list){
    if(!c.amount)continue;
    if(c.shared){junctions.push(c);continue;}
    const {p,q,a,b,dx,dy}=c;
    const x=q[0]-p[0]-dx,y=q[1]-p[1]-dy;
    if(c.amount===1){
      p[0]=q[0]=a<=b?p[0]+a*x:q[0]-b*x;
      p[1]=q[1]=a<=b?p[1]+a*y:q[1]-b*y;
    }else{
      p[0]+=a*x;p[1]+=a*y;q[0]-=b*x;q[1]-=b*y;
    }
  }
  if(junctions.length)solveJunctions(junctions);
}

export function solveGlue(group,frames,pose,report){
  const states=new Map();
  for(const r of group.members){
    const {base,result}=frames.get(r);
    states.set(r,{points:result.posedVertices.map(p=>at(base,p)),sides:[]});
  }
  const list=constraints(group.edges,states,pose);
  const {sourceEdge}=group.edges[0].rule;
  project(list,group.edges.length>1||sourceEdge[0]===sourceEdge.at(-1));
  for(const {p,q,id,initial,dx,dy,amount,junction} of list){
    const value=report[id]??={mode:'both',stations:0,segments:-1,initialGapPx:0,finalGapPx:0,residualErrorPx:0};
    value.stations++;value.segments++;
    value.initialGapPx=Math.max(value.initialGapPx,initial);
    value.finalGapPx=Math.max(value.finalGapPx,dist(p,q));
    if(junction?.conflict)value.priorityConflict??=junction.conflict;
    if(junction?.issue?.error>(value.junctionIssue?.error??0))value.junctionIssue=junction.issue;
    const error=amount?Math.hypot(q[0]-p[0]-dx,q[1]-p[1]-dy):0;
    value.residualErrorPx=Math.max(value.residualErrorPx,error);
  }
  for(const [r,{points,sides}] of states){
    const {result,base}=frames.get(r),back=invert(base);
    for(const s of sides)s.goals=s.edge.map(i=>at(back,points[i]));
    result.posedVertices=edgePositions(result.posedVertices,sides,r.seamSupport);
    result.motion=cageMotion(r.skin.mesh,result.posedVertices,r.basis,!r.flat);
    result.affine=result.motion.affine;
  }
}
