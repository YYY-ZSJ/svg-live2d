import {at,mul,rad,unit} from './geometry.mjs';
import {driverValue} from './skeleton.mjs';
import {sectionTrimKnots} from './skin-curve-sheet.mjs';

const lerp=(a,b,t)=>a.map((n,i)=>n+(b[i]-n)*t);
const length=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const direction=(a,b)=>Math.atan2(b[1]-a[1],b[0]-a[0]);
const matrixAt=(a,angle)=>[Math.cos(angle),Math.sin(angle),-Math.sin(angle),Math.cos(angle),...a];
const clamp=t=>Math.max(0,Math.min(1,t));
const between=(a,b,c)=>{const dx=c[0]-a[0],dy=c[1]-a[1],d2=dx*dx+dy*dy;
  return length(b,lerp(a,c,d2?clamp(((b[0]-a[0])*dx+(b[1]-a[1])*dy)/d2):0));};

// The template uses Catmull-Rom and arc-length reparameterization. In Bézier form the
// control hull supplies a measurable flatness bound instead of a fixed 24 samples per span.
export function arcTable(spine,tolerance) {
  const points=[spine[0]];let error=0;
  function flatten(a,b,c,d,depth) {
    const bound=Math.max(between(a,b,d),between(a,c,d));
    if (bound<=tolerance) {points.push(d);error=Math.max(error,bound);return;}
    if (depth>=14) throw Error('中线达到细分上限，请检查重复拐点或放宽误差');
    const ab=lerp(a,b,.5),bc=lerp(b,c,.5),cd=lerp(c,d,.5),p=lerp(ab,bc,.5),q=lerp(bc,cd,.5),mid=lerp(p,q,.5);
    flatten(a,ab,p,mid,depth+1);flatten(mid,q,cd,d,depth+1);
  }
  for(let i=0;i<spine.length-1;i++) {
    const a=spine[i],d=spine[i+1],prev=spine[Math.max(0,i-1)],next=spine[Math.min(spine.length-1,i+2)];
    flatten(a,a.map((v,j)=>v+(d[j]-prev[j])/6),d.map((v,j)=>v-(next[j]-a[j])/6),d,0);
  }
  const lengths=[0];for(let i=1;i<points.length;i++)lengths.push(lengths.at(-1)+length(points[i-1],points[i]));
  const total=lengths.at(-1);
  if (!(total>1e-8))throw Error('中线无长度');
  return {points,u:lengths.map(d=>d/total),length:total,error};
}

function interval(values,x) {
  let lo=0,hi=values.length-1;
  while(hi-lo>1){const mid=(lo+hi)>>1;if(values[mid]<=x)lo=mid;else hi=mid;}
  return [lo,hi,clamp((x-values[lo])/(values[hi]-values[lo]))];
}
function interpolate(values,x,points) {
  const [a,b,t]=interval(values,x);return lerp(points[a],points[b],t);
}
function rings(points,widths,tangents) {
  return points.flatMap((p,i)=>{
    const angle=tangents[i],x=-Math.sin(angle)*widths[i],y=Math.cos(angle)*widths[i];
    return [[p[0]-x,p[1]-y],[p[0]+x,p[1]+y]];
  });
}

export function orderedCurves(curves) {
  const map=new Map(curves.map(c=>[c.id,c])),seen=new Set(),pending=new Set(),list=[];
  function visit(c){
    if(seen.has(c.id))return;
    if(pending.has(c.id))throw Error('发束连接循环 '+c.id);
    pending.add(c.id);
    if(c.parent){const p=map.get(c.parent.id);if(!p)throw Error('找不到主发束 '+c.parent.id);visit(p);}
    seen.add(c.id);pending.delete(c.id);list.push(c);
  }
  curves.forEach(visit);return list;
}

// The cross-section endpoints interpolate along the parent's actual rendered edge.
export function curveEdge(vertices,station,span) {
  return span.map(s=>lerp(vertices[2*station],vertices[2*station+1],(1+s)/2));
}
export function matchEdge(from,to) {
  const l=length(...from),target=length(...to);
  if (l<1e-8||target<1e-8) throw Error('发束连接边退化');
  const a=direction(...to)-direction(...from),k=target/l;
  return mul(matrixAt(to[0],a),mul([k,0,0,k,0,0],[1,0,0,1,-from[0][0],-from[0][1]]));
}

function bindCurve(c,children,parameters) {
  const arc=arcTable(c.spine,c.tolerance??.3),regular=Math.max(2,c.segments??12);
  const samples=[...arc.u,...sectionTrimKnots(c,arc),...c.controls.map(p=>p.u),...c.widths.map(w=>w[0]),...children.map(ch=>ch.parent.at),...Array.from({length:regular+1},(_,i)=>i/regular)];
  const knots=[...new Set(samples)].sort((a,b)=>a-b).filter((v,i,a)=>!i||v-a[i-1]>1e-8),u=[0];
  const controlU=c.controls.map(k=>k.u),drivers=c.controls.map(k=>{
    const coeffs=new Map();
    for(const d of k.drivers??[]){const p=parameters[d.parameter],rest=d.rest??p.default??0;
      const [gain,offset]=coeffs.get(d.parameter)??[0,0];coeffs.set(d.parameter,[gain+d.gain,offset-d.gain*rest]);}
    return coeffs;
  });
  for(let i=1;i<knots.length;i++){
    const a=knots[i-1],b=knots[i],[lo,hi]=interval(controlU,(a+b)/2);
    const names=new Set([...drivers[lo].keys(),...drivers[hi].keys()]);
    let variation=0;
    for(const name of names){
      const p=parameters[name];
      // Both endpoints depend on the same parameter, so equal rigid drivers cancel.
      const [a,c]=drivers[lo].get(name)??[0,0],[b,d]=drivers[hi].get(name)??[0,0];
      const slope=b-a,offset=d-c;
      variation+=Math.max(Math.abs(slope*p.min+offset),Math.abs(slope*p.max+offset));
    }
    const turn=rad(variation)*(b-a)/(controlU[hi]-controlU[lo]),tolerance=c.tolerance??.3;
    const halfWidth=Math.max(...c.widths.map(w=>w[1]));
    // End spans hold their tangent at the joint. Their local displacement bound is L*turn/2.
    const splits=Math.max(1,Math.ceil(Math.sqrt((arc.length*(b-a)*turn+halfWidth*turn*turn)/(2*tolerance))));
    for(let j=1;j<=splits;j++)u.push(j===splits?b:a+(b-a)*j/splits);
  }
  if (u.length>300) throw Error('中线截面超过 300 个，请放宽误差或简化中线');
  const rest=u.map(t=>interpolate(arc.u,t,arc.points)),widths=u.map(t=>interpolate(c.widths.map(k=>k[0]),t,c.widths.map(k=>[k[1]]))[0]);
  // Arc-table tangents are sampled independently of any extra branch/pose stations.
  const segmentTangents=arc.points.slice(1).map((p,i)=>direction(arc.points[i],p));
  const tangentsAt=arc.u.map((_,i)=>{
    const a=segmentTangents[Math.max(0,i-1)],b=segmentTangents[Math.min(i,segmentTangents.length-1)];
    return [Math.cos(a)+Math.cos(b),Math.sin(a)+Math.sin(b)];
  });
  const tangents=u.map(t=>{const [x,y]=c.sectionAxis??interpolate(arc.u,t,tangentsAt);return Math.atan2(y,x);});
  const vertices=rings(rest,widths,tangents),triangles=[];
  for(let i=0;i<u.length-1;i++){const j=2*i;triangles.push([j,j+2,j+3],[j,j+3,j+1]);}
  return {id:c.id,source:c,u,rest,widths,mesh:{vertices,triangles},error:arc.error,length:arc.length};
}

// Original paint can extend beyond the authored first or last centerline point.
// Cap vertices share that endpoint's material frame; the joint itself stays at the authored root.
function bindCaps(r) {
  const {vertices,triangles}=r.mesh,last=r.u.length-1;
  const station=vertices.map((_,i)=>i>>1);
  for (const [i,neighbour,extent] of [[0,1,r.source.caps?.[0]],[last,last-1,r.source.caps?.[1]]]) {
    if(!extent)continue;
    const a=r.rest[i],b=r.rest[neighbour],factor=extent/length(a,b),start=vertices.length,j=2*i;
    const offset=r.source.sectionAxis?.map(n=>n*extent*(i===0?-1:1))??a.map((n,k)=>(n-b[k])*factor);
    for(const p of vertices.slice(j,j+2))vertices.push(p.map((n,k)=>n+offset[k]));
    station.push(i,i);
    const [lo,hi]=i===0?[start,j]:[j,start];triangles.push([lo,hi,hi+1],[lo,hi+1,lo+1]);
  }
  return station;
}

export function makeCurveRig(rig) {
  const defs=orderedCurves(rig.curves??[]),items=new Map();
  for(const def of defs){
    const r=bindCurve(def,defs.filter(c=>c.parent?.id===def.id),rig.parameters);items.set(def.id,r);
    if(def.parent){
      const parent=items.get(def.parent.id),station=parent.u.findIndex(u=>Math.abs(u-def.parent.at)<1e-7);
      r.station=station;r.shared=curveEdge(parent.mesh.vertices,station,def.parent.span);
      const middle=lerp(...r.shared,.5);
      if(length(middle,r.rest[0])>(def.tolerance??.3))throw Error('子发束根应位于主束指定截面的中点 '+def.id);
      const local=r.mesh.vertices.slice(0,2),reach=Math.max(...r.widths)*2;
      r.mesh.vertices=r.mesh.vertices.map((p,i)=>{
        const t=clamp(r.u[i>>1]*r.length/reach),gain=1-t*t*(3-2*t),k=i%2;
        return p.map((v,j)=>v+gain*(r.shared[k][j]-local[k][j]));
      });
    }
    r.vertexStations=bindCaps(r);
    r.controlStations=r.source.controls.map(k=>k.u);
  }
  function solve(pose) {
    const frames=new Map();
    for(const [id,r] of items){
      const d=r.source,parent=d.parent&&frames.get(d.parent.id),base=parent?parent.frames[r.station]:unit;
      const values=d.controls.map(k=>[driverValue(k.drivers,pose,rig.parameters)]);
      const angles=r.u.map(u=>rad(interpolate(r.controlStations,u,values)[0]));
      // Piece lengths and material stations are fixed in the rest spine.
      const local=[r.rest[0]];
      for(let i=0;i<r.u.length-1;i++){
        const angle=i===0?angles[0]:i===r.u.length-2?angles.at(-1):(angles[i]+angles[i+1])/2;
        const a=r.rest[i],b=r.rest[i+1],p=local[i],dx=b[0]-a[0],dy=b[1]-a[1],c=Math.cos(angle),s=Math.sin(angle);
        local.push([p[0]+dx*c-dy*s,p[1]+dx*s+dy*c]);
      }
      const centers=local.map(p=>at(base,p));
      const baseAngle=Math.atan2(base[1],base[0]);
      const framesAt=centers.map((p,i)=>mul(matrixAt(p,baseAngle+angles[i]),[1,0,0,1,-r.rest[i][0],-r.rest[i][1]]));
      const vertices=r.mesh.vertices.map((p,i)=>at(framesAt[r.vertexStations[i]],p));
      if(parent)[vertices[0],vertices[1]]=curveEdge(parent.vertices,r.station,d.parent.span);
      // Compare in the strand's own frame so a moving parent cannot inflate its travel.
      const tipTravel=length(local.at(-1),r.rest.at(-1));
      frames.set(id,{centers,frames:framesAt,vertices,tipTravel});
    }
    return frames;
  }
  return {items,solve};
}
