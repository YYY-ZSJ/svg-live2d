import {triangleArea} from './keyforms.mjs';
import {normalizedWeights,vertexWeights} from './skin-weights.mjs';

const keepArea=.65,edgeBudget=.30,epsilon=1e-9;
const vector=(a,b)=>[b[0]-a[0],b[1]-a[1]];
const cross=(a,b)=>a[0]*b[1]-a[1]*b[0];
const magnitude=p=>Math.hypot(p[0],p[1]);

// Along a linear vertex blend the signed area is quadratic. A face may turn
// inside out and back even when both end poses have identical positive areas.
export function areaLimit(a,b,c,max=1){
  const value=x=>(a*x+b)*x+c;
  let high=a>0?Math.min(max,Math.max(0,-b/(2*a))):max;
  if(value(high)>=-epsilon)return max;
  let low=0;
  for(let i=0;i<30;i++){
    const mid=(low+high)/2;
    if(value(mid)<0)high=mid;else low=mid;
  }
  return low;
}

export function motionLimit(){
  return {share:1,minimum:Infinity,original:Infinity,maxEdge:0,folds:0,priorFolds:0};
}

function limit(report,share,id,time,face,cause){
  if(share>=report.share)return;
  report.share=share;
  report.worst={id,time,face,cause};
}

export function compareStroke(report,skin,from,to,time){
  const {id,mesh}=skin,delta=to.map((p,i)=>vector(from[i],p));
  const minRatio=skin.foldGuard?.minRatio??0;
  for(const [face,t] of mesh.triangles.entries()){
    const [i,j,k]=t,rest=triangleArea(mesh.vertices[i],mesh.vertices[j],mesh.vertices[k]);
    const u=vector(from[i],from[j]),v=vector(from[i],from[k]);
    const p=vector(delta[i],delta[j]),q=vector(delta[i],delta[k]);
    const start=cross(u,v)/rest,end=triangleArea(to[i],to[j],to[k])/rest;
    if(!(rest>0)||!Number.isFinite(start+end))throw Error('无法核验网格 '+id+' 的面 '+face);
    report.original=Math.min(report.original,start);
    report.minimum=Math.min(report.minimum,end);
    if(start<=0)report.priorFolds++;
    if(end<=0)report.folds++;
    const floor=Math.min(start,Math.max(minRatio,start*keepArea));
    const share=areaLimit(cross(p,q)/rest,(cross(u,q)+cross(p,v))/rest,start-floor,report.share);
    limit(report,share,id,time,face,'面积');
    for(let n=0;n<3;n++){
      const a=t[n],b=t[(n+1)%3],size=magnitude(vector(from[a],from[b]));
      const change=magnitude(vector(delta[a],delta[b]));
      const ratio=change/Math.max(size,Math.sqrt(rest)*epsilon);
      report.maxEdge=Math.max(report.maxEdge,ratio);
      if(ratio>edgeBudget+epsilon)limit(report,edgeBudget/ratio,id,time,face,'边向量');
    }
  }
}

// Mix the actual normalized edit. Scaling the input strength would produce a
// different result when the brush saturates a share or meets a locked bone.
export function blendStroke(before,after,share){
  if(!(share>0&&share<=1))throw Error('本笔没有可应用的改动比例');
  if(share===1)return after;
  const rows=after.vertexWeights.map((row,i)=>{
    const old=vertexWeights(before,i);
    if(row===old)return old;
    const prior=normalizedWeights(old),next=normalizedWeights(row);
    const ids=new Set([...Object.keys(prior),...Object.keys(next)]);
    const weight=(v,k)=>Object.hasOwn(v,k)?v[k]:0;
    return Object.fromEntries(Array.from(ids,k=>[k,weight(prior,k)*(1-share)+weight(next,k)*share]));
  });
  return {...after,vertexWeights:rows};
}
