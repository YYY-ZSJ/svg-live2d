import {at,unit} from './geometry.mjs';
import {pathSegments} from './path-data.mjs';
import {cutBezier} from './path-topology.mjs';
import {facesFor} from './skin-topology.mjs';

const paramTolerance=1e-9;
const segmentCommands={2:'L',3:'Q',4:'C'};
const cross=(a,b,p)=>(b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]);
const bezierValue=(a,t)=>a.length===1?a[0]:bezierValue(a.slice(1).map((v,i)=>a[i]+(v-a[i])*t),t);

// A triangle's supporting line evaluated on a Bézier is a scalar Bernstein polynomial.
// Its stationary points partition [0,1] into monotone spans, including tangential roots.
function roots(values){
  const scale=Math.max(...values.map(Math.abs));
  if(!scale||values.length<2)return [];
  const v=values.map(x=>x/scale);
  if(Math.min(...v)>0||Math.max(...v)<0)return [];
  if(v.length===2){
    const t=v[0]/(v[0]-v[1]);return t>0&&t<1?[t]:[];
  }
  const critical=roots(v.slice(1).map((x,i)=>x-v[i])),knots=[0,...critical,1];
  const result=critical.filter(t=>Math.abs(bezierValue(v,t))<1e-12);
  for(let i=1;i<knots.length;i++){
    let lo=knots[i-1],hi=knots[i];const a=bezierValue(v,lo),b=bezierValue(v,hi);
    if(a*b>=0)continue;
    while(hi-lo>paramTolerance/16){
      const mid=(hi+lo)/2;if(bezierValue(v,mid)*a>0)lo=mid;else hi=mid;
    }
    result.push((lo+hi)/2);
  }
  return result.sort((a,b)=>a-b);
}

// A piecewise-affine disk with consistently oriented faces is injective when its boundary is simple.
export function simpleDiskBoundary(mesh){
  const edges=[...facesFor(mesh.triangles).values()],rim=edges.filter(e=>e.length===1).map(e=>e[0]);
  const vertices=new Set(mesh.triangles.flat()),next=new Map(rim.map(e=>[e.a,e.b]));
  if(!rim.length||vertices.size-edges.length+mesh.triangles.length!==1||next.size!==rim.length||
     edges.some(e=>e.length>2||(e.length===2&&e[0].a!==e[1].b)))return ()=>false;
  let current=rim[0].a;const seen=new Set();
  while(next.has(current)&&!seen.has(current)){seen.add(current);current=next.get(current);}
  if(current!==rim[0].a||seen.size!==rim.length)return ()=>false;
  return points=>rim.every((edge,i)=>{
    const a=points[edge.a],b=points[edge.b];
    return rim.slice(i+1).every(other=>{
      if([edge.a,edge.b].some(v=>v===other.a||v===other.b))return true;
      const c=points[other.a],d=points[other.b];
      if([0,1].some(k=>Math.min(a[k],b[k])>Math.max(c[k],d[k])||Math.min(c[k],d[k])>Math.max(a[k],b[k])))return true;
      return cross(a,b,c)*cross(a,b,d)>0||cross(c,d,a)*cross(c,d,b)>0;
    });
  });
}

function onEdge(a,b,p){
  const dx=b[0]-a[0],dy=b[1]-a[1],length=dx*dx+dy*dy;
  const u=((p[0]-a[0])*dx+(p[1]-a[1])*dy)/length;
  return u>=-paramTolerance&&u<=1+paramTolerance;
}
function faceAt(faces,point){
  return faces.findIndex(([a,b,c])=>{
    const area=cross(a,b,c);if(!area)return false;
    return cross(a,b,point)/area>=-paramTolerance&&cross(b,c,point)/area>=-paramTolerance&&cross(c,a,point)/area>=-paramTolerance;
  });
}
function splitCurve(points,edges,faces){
  const times=[1];
  for(const [a,b] of edges)for(const t of roots(points.map(p=>cross(a,b,p)))){
    if(t<=paramTolerance||t>=1-paramTolerance)continue;
    if(onEdge(a,b,cutBezier(points,t)[0].at(-1)))times.push(t);
  }
  times.sort((a,b)=>a-b);
  let last=0;const spans=[];
  for(const t of times){
    if(t-last<=paramTolerance)continue;
    const face=faceAt(faces,cutBezier(points,(last+t)/2)[0].at(-1));
    if(face<0)throw Error('笔触超出静止材质网格');
    if(spans.at(-1)?.face===face)spans.at(-1).end=t;else spans.push({face,end:t});
    last=t;
  }
  let remaining=points;last=0;
  return spans.map(({face,end})=>{
    const [part,rest]=end===1?[remaining,null]:cutBezier(remaining,(end-last)/(1-last));
    last=end;remaining=rest;
    return {face,points:part};
  });
}

export function materialPathCompiler(mesh){
  const faces=mesh.triangles.map(t=>t.map(i=>mesh.vertices[i]));
  const edges=[...facesFor(mesh.triangles).values()].map(([{a,b}])=>[mesh.vertices[a],mesh.vertices[b]]);
  return (d,into=unit)=>{
    const pieces=[];let start,last,open=false;
    function close(){
      if(!open)return;
      if(last[0]!==start[0]||last[1]!==start[1])pieces.push(...splitCurve([last,start],edges,faces));
      pieces.push({type:'Z'});open=false;
    }
    for(const s of pathSegments(d)){
      if(s.type==='M'){
        close();start=last=at(into,s.end);const face=faceAt(faces,start);
        if(face<0)throw Error('笔触起点位于材质网格外');
        pieces.push({type:'M',face,point:start});open=true;continue;
      }
      if(s.type==='Z'){close();last=start;continue;}
      if(s.type==='A')throw Error('椭圆弧笔触使用原生材质采样');
      if(!open)throw Error('闭合后的相连子路径需要单独起点');
      const controls=s.c1?[s.from,s.c1,s.c2,s.end]:s.q?[s.from,s.q,s.end]:[s.from,s.end];
      const points=controls.map(p=>at(into,p));pieces.push(...splitCurve(points,edges,faces));last=points.at(-1);
    }
    close();return pieces;
  };
}

// Original source d is retained. Only the display path is written, in its original local space.
export function drawMaterialPath(pieces,matrices,back=unit){
  const xy=(m,p)=>at(back,at(m,p)).map(v=>+v.toFixed(8)).join(' ');
  return pieces.map(p=>{
    if(p.type==='Z')return 'Z';
    const m=matrices[p.face];
    if(p.type==='M')return 'M'+xy(m,p.point);
    return segmentCommands[p.points.length]+p.points.slice(1).map(q=>xy(m,q)).join(' ');
  }).join(' ');
}
