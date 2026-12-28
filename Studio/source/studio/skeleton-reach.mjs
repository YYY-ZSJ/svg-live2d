import {rad} from './geometry.mjs';

// Root isolation on [0,1]. The derivative partitions a polynomial into monotone intervals.
// We only use degrees 1..4. Bisection to double precision also covers near-tangent targets.
function crossing(f,lo,hi,atLo){
  const sign=atLo<0;
  for(let i=0;i<52;i++){
    const mid=(lo+hi)/2,v=f(mid);
    if(v===0||mid===lo||mid===hi)return mid;
    if((v<0)===sign)lo=mid;else hi=mid;
  }
  return (lo+hi)/2;
}
function unitRoots(coeff){
  const degree=coeff.length-1;
  if(degree===1){
    const x=-coeff[0]/coeff[1];
    return x>0&&x<=1?[x]:[];
  }
  const knots=unitRoots(coeff.slice(1).map((c,i)=>c*(i+1))),out=[];
  const evaluate=t=>coeff.reduceRight((v,c)=>v*t+c,0);
  let lo=0,a=coeff[0];
  for(const hi of [...knots,1]){
    const b=evaluate(hi);
    if(a*b<0)out.push(crossing(evaluate,lo,hi,a));
    if(b===0)out.push(hi);
    lo=hi;a=b;
  }
  return out;
}

// D is the first bone's local stretch/shear divided by its absolute X scale.
// The tip moves along an ellipse D(joint + link * [cos, sin]). Split one bend
// half at all extrema of its squared radius using tan(angle/2) and its reciprocal.
function extrema(a,b,c,length,tip){
  const u=(c-a)*tip,z=a*length;
  if(b===0){
    const cos=z/u;
    return cos>-1&&cos<1?[Math.acos(cos)]:[];
  }
  const p=[b*(length+tip),2*(u-z),-6*b*tip,-2*(z+u),b*(tip-length)];
  const first=unitRoots(p).map(x=>2*Math.atan(x));
  const last=unitRoots(p.reverse()).reverse().map(x=>Math.PI-2*Math.atan(x));
  return [...first,...last];
}

function targetDistance(c,d,low,high){
  if(c.solver==='axis'&&c.softness>0){
    // Join the linear approach to a hard limit with a tangent-matched quadratic.
    const soft=c.softness;
    if(d>high-soft){
      const remaining=Math.max(0,high+soft-d);
      return Math.max(low,high-remaining**2/(4*soft));
    }
  }
  if(!c.stretch&&c.softness>0&&high>low){
    const soft=Math.min(c.softness,high-low),start=high-soft;
    if(d>start)return high-soft*Math.exp(-(d-start)/soft);
  }
  return Math.min(high,Math.max(low,d));
}

function elliptical(c,first,joint,length,tip,d){
  const x=joint.x/length,y=joint.y/length,side=c.bend??1;
  const ratio=first.scaleY/first.scaleX,k=ratio*Math.tan(rad(first.shear));
  const ex=x+k*y,ey=ratio*y,nx=side*(k*x-y),ny=side*ratio*x;
  const a=ex*ex+ey*ey,b=ex*nx+ey*ny,h=nx*nx+ny*ny;
  const radius=t=>{
    const s=length+tip*Math.cos(t),v=tip*Math.sin(t);
    return Math.hypot(ex*s+nx*v,ey*s+ny*v);
  };
  const turns=[0,...extrema(a,b,h,length,tip),Math.PI];
  const ranges=turns.map(radius),reach=Math.max(...ranges);
  const desired=targetDistance(c,d,Math.min(...ranges),reach);
  // Prefer the branch spanning the widest distance range. Picking the first root
  // instead flips between two valid elbow poses as the shorter branch starts or ends.
  let selected=-1,width=-1;
  for(let i=0;i+1<ranges.length;i++){
    const from=ranges[i],to=ranges[i+1],span=Math.abs(to-from);
    if(desired<Math.min(from,to)||desired>Math.max(from,to)||span<=width)continue;
    selected=i;width=span;
  }
  if(selected<0)throw Error('求解弯曲角时关节距离无效 '+c.id);
  const i=selected;
  if(desired===ranges[i])return {turn:turns[i],reach};
  if(desired===ranges[i+1])return {turn:turns[i+1],reach};
  return {turn:crossing(t=>radius(t)-desired,turns[i],turns[i+1],ranges[i]-desired),reach};
}

export function foldAngle(c,first,joint,length,tip,d){
  if(c.solver==='axis'&&c.softness>0)c={...c,softness:c.softness*(1+Math.abs(joint.scaleX))/2};
  if(first.shear!==0||Math.abs(first.scaleX)!==Math.abs(first.scaleY))
    return elliptical(c,first,joint,length,tip,d);
  const reach=length+tip,r=targetDistance(c,d,Math.abs(length-tip),reach);
  const cosine=(r*r-length*length-tip*tip)/(2*length*tip);
  return {turn:Math.acos(Math.max(-1,Math.min(1,cosine))),reach};
}
