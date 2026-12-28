const bezierAt = (p, a, b) => 3 * (1-p) * p * ((1-p)*a + p*b) + p*p*p;

function ease(t, curve) {
  if (curve === 'step') return 0;
  if (curve === 'linear') return t;
  if (!Array.isArray(curve)) return t*t*(3-2*t);
  const [x1,y1,x2,y2] = curve;
  let lo=0, hi=1;
  // Solve x(u)=t before evaluating the y coordinate of the same Bézier.
  for (let i=0; i<32; i++) {
    const u=(lo+hi)/2;
    if (bezierAt(u,x1,x2)<t) lo=u; else hi=u;
  }
  return bezierAt((lo+hi)/2,y1,y2);
}

export function sampleTrack(keys,t,defaultCurve='smooth') {
  let lo=0, hi=keys.length-1;
  if (t<=keys[lo][0]) return keys[lo][1];
  if (t>=keys[hi][0]) return keys[hi][1];
  while (lo+1<hi) {
    const mid=(lo+hi)>>>1;
    if (keys[mid][0]<=t) lo=mid; else hi=mid;
  }
  const [start,value,curve=defaultCurve]=keys[lo], [end,next]=keys[hi];
  if (start===t) return value;
  return value+(next-value)*ease((t-start)/(end-start),curve);
}
