// The display metric is an 8-bit premultiplied channel difference. Hidden RGB cannot count as evidence.
export const colorThreshold=8;
export function colorDelta(a,b,i){
  const aa=a[i+3],ba=b[i+3];
  let d=Math.abs(aa-ba);
  for(let k=0;k<3;k++)d=Math.max(d,Math.abs(Math.round(a[i+k]*aa/255)-Math.round(b[i+k]*ba/255)));
  return d;
}
