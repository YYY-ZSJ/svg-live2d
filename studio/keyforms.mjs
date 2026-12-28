import {around, mul, rotate, unit} from './geometry.mjs';

function basis(axis,value) {
  const keys=axis.keys;
  if(axis.repeat&&(value<keys[0]||value>keys.at(-1))){
    const period=keys.at(-1)-keys[0];
    value=keys[0]+((value-keys[0])%period+period)%period;
  }
  if (value<=keys[0]) return [[keys[0],1]];
  let j=1;
  while(j<keys.length&&keys[j]<value)j++;
  if (j===keys.length) return [[keys.at(-1),1]];
  if (value===keys[j]) return [[keys[j],1]];
  const t=(value-keys[j-1])/(keys[j]-keys[j-1]);
  return [[keys[j-1],1-t],[keys[j],t]];
}

// Each optional axis window scales the authored deviation from the rest shape.
function influenceAt(value,window){
  if(!window)return 1;
  const [low,peak,high]=window;
  if(value===peak)return 1;
  if(value<=low||value>=high)return 0;
  return value<peak?(value-low)/(peak-low):(high-value)/(high-peak);
}

export function withoutAxisInfluence(form){
  return {...form,axes:form.axes.map(({influence,...axis})=>axis)};
}

function arcMove([x,y],corners,keys){
  const [[a,w],[b,u]]=corners,total=w+u;
  if(!total)return [0,0];
  const polar=k=>{
    const [dx,dy]=keys.get(k)?.move??[0,0];
    return [Math.hypot(dx-x,dy-y),Math.atan2(dy-y,dx-x)];
  };
  const [r,start]=polar(a),[s,end]=polar(b),delta=end-start;
  const angle=start+Math.atan2(Math.sin(delta),Math.cos(delta))*u/total;
  return [x*total+(r*w+s*u)*Math.cos(angle),y*total+(r*w+s*u)*Math.sin(angle)];
}

function accumulate(value,v,w,vertices){
  const d=v.offsets;
  if(d&&vertices&&v.movesVertices)for(let j=0;j<d.length/2;j++){
    const p=vertices[j];
    p[0]+=d[j*2]*w;p[1]+=d[j*2+1]*w;
  }
  if(!value)return;
  if(v.move){value.move[0]+=v.move[0]*w;value.move[1]+=v.move[1]*w;}
  if(v.scale){value.scale[0]+=(v.scale[0]-1)*w;value.scale[1]+=(v.scale[1]-1)*w;}
  value.angle+=(v.angle??0)*w;
  value.opacity+=((v.opacity??1)-1)*w;
  if(v.visible===false)value.visibility-=w;
  if(d&&!vertices)for(let j=0;j<d.length;j+=2){
    const out=value.offsets[j/2]??=[0,0];
    out[0]+=d[j]*w;out[1]+=d[j+1]*w;
  }
}

// Numeric keys avoid allocating a coordinate string at every corner of every frame.
// A missing branch remains the identity contribution of the sparse lattice.
export function buildKeyform(form,cache) {
  const keys=new Map(),axes=form.axes.map(a=>bindAxis(a,cache));
  const pivot=form.pivot?[...form.pivot]:[0,0];
  let onlyOffsets=!form.arc;
  for(const key of form.keys){
    let level=keys;
    for(let i=0;i<key.at.length-1;i++){
      const n=key.at[i];
      if(!level.has(n))level.set(n,new Map());
      level=level.get(n);
    }
    const v=key.value;
    if(v.move||v.scale||v.angle||v.opacity!=null||v.visible===false)onlyOffsets=false;
    const offsets=v.offsets?new Float64Array(v.offsets.flat()):null;
    level.set(key.at.at(-1),{move:v.move&&[...v.move],angle:v.angle,scale:v.scale&&[...v.scale],opacity:v.opacity,visible:v.visible,
      offsets,movesVertices:offsets?.some(n=>n!==0)});
  }
  function sample(level,i,w,pairs,out,vertices){
    const pair=pairs[i];
    for(let j=0;j<pair.length;j++){
      const key=pair[j],next=level.get(key[0]);
      if(!next)continue;
      if(i+1===axes.length)accumulate(out,next,w*key[1],vertices);
      else sample(next,i+1,w*key[1],pairs,out,vertices);
    }
  }
  // A batch surface can accumulate offsets directly in its own per-instance vertices.
  const identity={matrix:unit,opacity:1,visibility:1,offsets:[]};
  return (pose,vertices)=>{
    const pairs=axes.map(axis=>axis(pose));
    const value=vertices&&onlyOffsets?null:{move:[0,0],angle:0,scale:[1,1],opacity:1,visibility:1,offsets:[]};
    if(axes.length)sample(keys,0,1,pairs,value,vertices);
    else if(keys.has(undefined))accumulate(value,keys.get(undefined),1,vertices);
    if(!value)return identity;
    // Subtracting up to 2^N corner weights from one can leave a fully hidden layer faintly positive or negative.
    if(value.opacity<=Number.EPSILON*(1<<axes.length))value.opacity=0;
    if(form.arc&&pairs[0]?.length===2)value.move=arcMove(form.arc,pairs[0],keys);
    if(value.angle===0&&value.scale[0]===1&&value.scale[1]===1){
      value.matrix=[1,0,0,1,value.move[0],value.move[1]];
      return value;
    }
    value.matrix=mul(rotate(pivot,value.angle),around(pivot,value.scale[0],0,0,value.scale[1]));
    value.matrix[4]+=value.move[0]; value.matrix[5]+=value.move[1];
    return value;
  };
}

// Share the last exact sample across all identical axes in one surface plan.
function bindAxis(source,cache){
  const key=cache&&JSON.stringify([source.parameter,source.keys,source.repeat,source.influence]);
  if(cache?.has(key))return cache.get(key);
  const axis={...source,keys:[...source.keys]};
  let last,pair;
  function sample(pose){
    const x=pose[axis.parameter]??axis.keys[0];
    if(pair&&x===last)return pair;
    pair=basis(axis,x);last=x;
    if(axis.influence)for(const pt of pair)pt[1]*=influenceAt(x,axis.influence);
    return pair;
  }
  cache?.set(key,sample);
  return sample;
}

export const minimumFaceArea=1e-9;
export function triangleArea(a,b,c) {
  return (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
}
export function signedArea([a,b,c]) {return triangleArea(a,b,c);}

export function checkCageBounds(bounds){
  if(!Array.isArray(bounds)||bounds.length!==4||!bounds.every(Number.isFinite)||bounds[2]<=0||bounds[3]<=0)
    throw Error('网格需要源局部边界 [x,y,w,h]');
}

export function regularCage(x,y,width,height,cols=2,rows=2) {
  const vertices=[],triangles=[];
  for (let j=0;j<=rows;j++) for (let i=0;i<=cols;i++) {
    const a=vertices.length;
    vertices.push([x+width*i/cols,y+height*j/rows]);
    if (i<cols&&j<rows) triangles.push([a,a+1,a+cols+2],[a,a+cols+2,a+cols+1]);
  }
  return {vertices,triangles};
}
