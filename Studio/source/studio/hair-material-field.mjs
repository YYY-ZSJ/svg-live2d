import {at} from './geometry.mjs';

const finitePoint=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);

// A curve strip can fold back on itself inside a wide curl. The material grid stays planar
// at rest. Its bindings to curve stations and observed stationary boundaries are computed once.
export function makeHairMaterialField(curve){
  const config=curve.source.materialField,{bounds,cells,pins}=config;
  if(!Array.isArray(bounds)||bounds.length!==4||!bounds.every(Number.isFinite)||
      bounds[2]<=bounds[0]||bounds[3]<=bounds[1]||!Number.isInteger(cells)||cells<2||cells>24||
      !Array.isArray(pins)||pins.length>256||!pins.every(finitePoint))throw Error('发束的二维材质范围、分辨率或固定边界无效');
  const w=bounds[2]-bounds[0],h=bounds[3]-bounds[1],step=Math.max(w,h)/cells;
  const nx=Math.max(1,Math.ceil(w/step)),ny=Math.max(1,Math.ceil(h/step));
  const vertices=[],triangles=[],influences=[];
  const segments=curve.rest.slice(1).map((b,i)=>{
    const a=curve.rest[i],dx=b[0]-a[0],dy=b[1]-a[1],squared=dx*dx+dy*dy;
    return {a,dx,dy,squared,length:Math.sqrt(squared)};
  });
  function weights(p){
    const values=new Float64Array(curve.rest.length),soft=(step/6)**2;
    let total=0;
    for(const [i,s] of segments.entries()){
      const x=p[0]-s.a[0],y=p[1]-s.a[1];
      const t=Math.max(0,Math.min(1,(x*s.dx+y*s.dy)/s.squared));
      const d=(x-t*s.dx)**2+(y-t*s.dy)**2;
      const w=s.length/(d+soft)**2;
      values[i]+=w*(1-t);values[i+1]+=w*t;total+=w;
    }
    let pin=0;
    // Contact samples are spaced by two cells. A support spanning two such intervals
    // blends the stationary region without making isolated, nearly rigid grid vertices.
    const contactSpacing=2*step,contactRadius=2*contactSpacing;
    for(const q of pins)pin+=contactSpacing/((p[0]-q[0])**2+(p[1]-q[1])**2+contactRadius**2)**2;
    const all=total+pin;
    return {fixed:pin/all,stations:Array.from(values,(w,i)=>[i,w/all]).filter(([,w])=>w>0)};
  }
  for(let y=0;y<=ny;y++)for(let x=0;x<=nx;x++){
    const p=[bounds[0]+x*w/nx,bounds[1]+y*h/ny];vertices.push(p);influences.push(weights(p));
    if(x<nx&&y<ny){
      const a=y*(nx+1)+x,b=a+1,c=a+nx+1,d=c+1;
      triangles.push([a,b,d],[a,d,c]);
    }
  }
  return {mesh:{vertices,triangles},posed(frame){
    const matrices=frame.get(curve.id).frames;
    return vertices.map((p,j)=>{
      const {fixed,stations}=influences[j];let x=fixed*p[0],y=fixed*p[1];
      for(const [i,w] of stations){const q=at(matrices[i],p);x+=w*q[0];y+=w*q[1];}
      return [x,y];
    });
  }};
}
