// Cubic Bézier derivatives are quadratic. Use five-point Gauss–Legendre on
// short intervals and compare against the two half intervals around tight turns.
const outer=Math.sqrt(5+2*Math.sqrt(10/7))/3;
const inner=Math.sqrt(5-2*Math.sqrt(10/7))/3;
const wOuter=(322-13*Math.sqrt(70))/900,wInner=(322+13*Math.sqrt(70))/900;
const maxDepth=12,maxSteps=24;

export function cubicSegment([x,y],[bx,by],[cx,cy],[dx,dy]){
  const u=3*(bx-x),v=3*(by-y),h=3*(cx-bx)-u,k=3*(cy-by)-v;
  const m=dx-x-u-h,n=dy-y-v-k;
  const vx=t=>u+t*(2*h+3*m*t),vy=t=>v+t*(2*k+3*n*t);
  const speed=t=>Math.hypot(vx(t),vy(t));
  function point(t){
    if(t===1)return [dx,dy];
    return [x+t*(u+t*(h+t*m)),y+t*(v+t*(k+t*n))];
  }
  function tangent(t){
    let a=vx(t),b=vy(t);
    if(Math.hypot(a,b)<1e-12){
      const sign=t===1?-1:1;
      a=sign*(h+3*m*t);b=sign*(k+3*n*t);
      if(Math.hypot(a,b)<1e-12){a=m;b=n;}
    }
    return Math.atan2(b,a);
  }
  return {point,tangent,speed};
}

function lengthOf(speed,a,b){
  const center=(b+a)/2,radius=(b-a)/2;
  const pair=u=>speed(center-radius*u)+speed(center+radius*u);
  return radius*(128/225*speed(center)+wInner*pair(inner)+wOuter*pair(outer));
}

export function distanceIndex(segments,distance){
  let lo=0,hi=segments.length;
  while(lo+1<hi){
    const mid=(lo+hi)>>1;
    if(segments[mid].start<distance)lo=mid;else hi=mid;
  }
  return segments[lo];
}

export function cubicLength({speed},tolerance){
  const spans=[];
  let length=0;
  function split(a,b,estimate,error,depth){
    const mid=(a+b)/2,left=lengthOf(speed,a,mid),right=lengthOf(speed,mid,b);
    if(depth<maxDepth&&Math.abs(left+right-estimate)>error){
      split(a,mid,left,error/2,depth+1);split(mid,b,right,error/2,depth+1);
    }else{
      if(left>0)spans.push({a,b:mid,start:length,size:left});
      length+=left;
      if(right>0)spans.push({a:mid,b,start:length,size:right});
      length+=right;
    }
  }
  split(0,1,lengthOf(speed,0,1),tolerance,0);
  function parameter(distance){
    if(distance<=0)return 0;
    if(distance>=length)return 1;
    const {a,b,start,size}=distanceIndex(spans,distance);
    const d=distance-start;
    let lo=a,hi=b,t=a+(b-a)*d/size;
    // Newton steps stay inside the current span. At a stationary handle
    // bisection remains well-defined even though the derivative is zero.
    for(let i=0;i<maxSteps;i++){
      const residual=lengthOf(speed,a,t)-d;
      if(Math.abs(residual)<=Math.min(tolerance,1e-9))break;
      if(residual>0)hi=t;else lo=t;
      const next=t-residual/speed(t);
      t=next>lo&&next<hi?next:(lo+hi)/2;
    }
    return t;
  }
  return {length,parameter};
}
