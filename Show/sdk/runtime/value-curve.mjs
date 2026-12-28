const bezierAt = (p, a, b) => 3 * (1-p) * p * ((1-p)*a + p*b) + p*p*p;

function ease(t, curve) {
  if (curve === 'step') return 0;
  if (curve === 'inverseStep') return 1;
  if (curve === 'linear') return t;
  if (!Array.isArray(curve)) return t*t*(3-2*t);
  const [x1,y1,x2,y2] = curve;
  return bezierAt(bezierParameter(t,x1,x2),y1,y2);
}

// x1 and x2 are normalized between the start and end abscissas.
export function bezierParameter(t,x1,x2){
  let lo=0, hi=1;
  // Solve x(u)=t before evaluating the y coordinate of the same Bézier.
  for (let i=0; i<32; i++) {
    const u=(lo+hi)/2;
    if (bezierAt(u,x1,x2)<t) lo=u; else hi=u;
  }
  return (lo+hi)/2;
}

// With both time handles in [0,1] the cubic is monotone even when x1 > x2.
export function curveValid(c){
  return c===undefined||['smooth','linear','step','inverseStep'].includes(c)||
    Array.isArray(c)&&c.length===4&&c.every(Number.isFinite)&&[c[0],c[2]].every(x=>x>=0&&x<=1);
}

export function handles(curve) {
  if(curve==='step'||curve==='inverseStep')return null;
  if(Array.isArray(curve))return curve;
  return curve==='linear'?[1/3,1/3,2/3,2/3]:[1/3,0,2/3,1];
}

export function reverseCurve(c){
  if(c==='step'||c==='inverseStep')return c==='step'?'inverseStep':'step';
  return Array.isArray(c)?[1-c[2],1-c[3],1-c[0],1-c[1]]:c;
}

// Interior minimum of dx/du. Near a vertical tangent a tiny clock change
// can produce a much larger change in the interpolated parameter.
export function slowestCurveTime([a,,b]){
  const quadratic=1+3*(a-b);
  if(quadratic<=0)return;
  const u=(2*a-b)/quadratic;
  if(u>0&&u<1)return bezierAt(u,a,b);
}

export const clockTime=(t,precision)=>precision==='float32'?Math.fround(t):t;
const timeAt=(key,precision)=>clockTime(key[0],precision);
export function authoredKey(keys,t,precision){
  if(!Number.isFinite(t))return;
  const at=clockTime(t,precision);
  return keys?.find(k=>timeAt(k,precision)===at);
}
export function trackSegment(keys,t,defaultCurve='smooth',precision) {
  let lo=0, hi=keys.length-1;
  if (t<=timeAt(keys[lo],precision)) return [lo,lo,0];
  if (t>=timeAt(keys[hi],precision)) return [hi,hi,0];
  while (lo+1<hi) {
    const mid=(lo+hi)>>>1;
    if (timeAt(keys[mid],precision)<=t) lo=mid; else hi=mid;
  }
  const start=timeAt(keys[lo],precision),curve=keys[lo][2]??defaultCurve;
  return [lo,hi,start===t?0:ease((t-start)/(timeAt(keys[hi],precision)-start),curve)];
}

export function sampleTrack(keys,t,defaultCurve='smooth',precision) {
  const [i,j,u]=trackSegment(keys,t,defaultCurve,precision),a=keys[i][1];
  return a+(keys[j][1]-a)*u;
}

export function discreteValue(keys,t){
  const [i,j,u]=trackSegment(keys,t,'step');
  return keys[u===1?j:i][1];
}
