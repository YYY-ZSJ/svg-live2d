export const paramTolerance=1e-9;

// De Casteljau in the same operation order as cutBezier. Probes only need
// the value, without the two control polygons created by a real split.
export function bezierOrdinate(t,a,b,c,d){
  const ab=a+(b-a)*t;
  if(c===undefined)return ab;
  const bc=b+(c-b)*t,abc=ab+(bc-ab)*t;
  if(d===undefined)return abc;
  const cd=c+(d-c)*t;
  return abc+(bc+(cd-bc)*t-abc)*t;
}
export const bezierValue=(v,t)=>bezierOrdinate(t,v[0],v[1],v[2],v[3]);

// The stationary points of a scalar Bernstein polynomial partition [0,1] into monotone spans, including tangential roots.
export function bezierRoots(values){
  const scale=Math.max(...values.map(Math.abs));
  if(!scale||values.length<2)return [];
  const v=values.map(x=>x/scale);
  if(Math.min(...v)>0||Math.max(...v)<0)return [];
  if(v.length===2){
    const t=v[0]/(v[0]-v[1]);return t>0&&t<1?[t]:[];
  }
  const critical=bezierRoots(v.slice(1).map((x,i)=>x-v[i])),knots=[0,...critical,1];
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
