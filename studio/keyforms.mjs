import {around, mul, rotate} from './geometry.mjs';

function basis(axis,value) {
  const keys=axis.keys;
  if (value<=keys[0]) return [[keys[0],1]];
  const j=keys.findIndex(k=>k>=value);
  if (j<0) return [[keys.at(-1),1]];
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

// Sparse multidimensional lattice. Unauthored corners introduce zero correction.
export function buildKeyform(form) {
  const keys=new Map(form.keys.map(k=>[k.at.join(','),k.value]));
  return pose=>{
    let corners=[[[],1]];
    for (const axis of form.axes) {
      const x=pose[axis.parameter]??axis.keys[0],support=influenceAt(x,axis.influence),pair=basis(axis,x);
      corners=corners.flatMap(([at,weight])=>pair.map(([v,w])=>[[...at,v],weight*w*support]));
    }
    const value={move:[0,0],angle:0,scale:[1,1],opacity:1,visibility:1,offsets:[]};
    for (const [at,weight] of corners) {
      const v=keys.get(at.join(','));
      if (!v) continue;
      for (let i=0;i<2;i++) {
        value.move[i]+=(v.move?.[i]??0)*weight;
        value.scale[i]+=((v.scale?.[i]??1)-1)*weight;
      }
      value.angle+=(v.angle??0)*weight;
      value.opacity+=((v.opacity??1)-1)*weight;
      value.visibility+=((v.visible===false?0:1)-1)*weight;
      (v.offsets??[]).forEach(([dx,dy],j)=>{
        const out=value.offsets[j]??=[0,0]; out[0]+=dx*weight; out[1]+=dy*weight;
      });
    }
    const pivot=form.pivot??[0,0];
    value.matrix=mul(rotate(pivot,value.angle),around(pivot,value.scale[0],0,0,value.scale[1]));
    value.matrix[4]+=value.move[0]; value.matrix[5]+=value.move[1];
    return value;
  };
}

export function signedArea([a,b,c]) {
  return (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
}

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
