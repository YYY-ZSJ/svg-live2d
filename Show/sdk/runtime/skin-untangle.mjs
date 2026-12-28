import {refinePositions} from './skin-refinement.mjs';

// Only used if the inexpensive local projections leave inverted or tiny faces.
// Penalize signed-area deficits together, retaining a spring to the artist's
// original posed vertices. Area scaling keeps the solve independent of SVG units.
const maxSteps=192,historyLimit=8,anchorWeight=.0005;
const lineDecrease=.001,minStep=1e-12,gradientTolerance=1e-10;
const unpack=x=>Array.from({length:x.length/2},(_,i)=>[x[2*i],x[2*i+1]]);

function areaEnergy(x,g,faces,rest,scale,target){
  let loss=0;
  for(let i=0;i<faces.length;i++){
    const t=faces[i],a=2*t[0],b=2*t[1],c=2*t[2];
    const u=x[b]-x[a],v=x[b+1]-x[a+1],s=x[c]-x[a],z=x[c+1]-x[a+1];
    const deficit=(u*z-v*s)/rest[i]-target;
    if(deficit>=0)continue;
    const k=scale*deficit/rest[i];
    loss+=scale*deficit*deficit/2;
    g[a]+=k*(v-z);g[a+1]+=k*(s-u);
    g[b]+=k*z;g[b+1]-=k*s;
    g[c]-=k*v;g[c+1]+=k*u;
  }
  return loss;
}

function evaluate(mesh,rest,fixed,origin,scale,target){
  const derived=mesh.refinements??[];
  return values=>{
    const x=derived.length?refinePositions(mesh,unpack(values)).flat():values;
    const g=new Float64Array(x.length);
    let loss=areaEnergy(x,g,mesh.triangles,rest,scale,target);
    for(let j=0;j<x.length;j++){
      const d=x[j]-origin[j];
      g[j]+=anchorWeight*d;loss+=anchorWeight*d*d/2;
    }
    // The gradient of a subdivided point belongs to its defining vertices.
    for(let i=derived.length-1;i>=0;i--){
      const {vertex,from,weights}=derived[i],v=2*vertex;
      for(let k=0;k<from.length;k++){
        const j=2*from[k];g[j]+=weights[k]*g[v];g[j+1]+=weights[k]*g[v+1];
      }
    }
    for(const i of fixed)g[2*i]=g[2*i+1]=0;
    return {loss,g};
  };
}

function dot(a,b){
  let sum=0;
  for(let i=0;i<a.length;i++)sum+=a[i]*b[i];
  return sum;
}
function add(x,a,b){
  for(let i=0;i<x.length;i++)x[i]+=a*b[i];
  return x;
}

// L-BFGS two-loop recursion. Store only a short history of displacement
// and gradient differences instead of a dense matrix per mesh.
function direction(gradient,history){
  const p=gradient.slice(),alpha=[];
  for(let j=history.length-1;j>=0;j--){
    const {s,y,r}=history[j];
    alpha[j]=dot(s,p)*r;add(p,-alpha[j],y);
  }
  if(history.length){
    const {s,y}=history.at(-1),factor=dot(s,y)/dot(y,y);
    for(let i=0;i<p.length;i++)p[i]*=factor;
  }
  for(let j=0;j<history.length;j++){
    const {s,y,r}=history[j];
    add(p,alpha[j]-r*dot(y,p),s);
  }
  return p;
}

function search(x,p,slope,loss,sample){
  const z=new Float64Array(x.length);
  for(let step=1;step>=minStep;step*=.5){
    for(let j=0;j<x.length;j++)z[j]=x[j]-step*p[j];
    const trial=sample(z);
    if(trial.loss<loss-lineDecrease*step*slope)return {...trial,z};
  }
}

export function untangle(mesh,rest,fixed,initial,seed,ratio){
  const scale=rest.reduce((a,b)=>a+b,0)/rest.length;
  const target=ratio+Math.min(.04,ratio);
  const sample=evaluate(mesh,rest,fixed,initial.flat(),scale,target),history=[];
  const x=Float64Array.from(seed.flat());
  let state=sample(x),steps=0;
  while(steps<maxSteps){
    const p=direction(state.g,history),slope=dot(p,state.g);
    if(!(slope>scale*gradientTolerance))break;
    const trial=search(x,p,slope,state.loss,sample);
    if(!trial)break;
    const s=add(trial.z.slice(),-1,x),y=add(trial.g.slice(),-1,state.g);
    const curvature=dot(s,y);
    if(curvature>Number.EPSILON*scale){
      history.push({s,y,r:1/curvature});
      if(history.length>historyLimit)history.shift();
    }
    x.set(trial.z);state=trial;steps++;
  }
  return {steps,points:refinePositions(mesh,unpack(x))};
}
