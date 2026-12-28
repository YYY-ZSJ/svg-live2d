import {at} from './geometry.mjs';
import {degrees} from './skeleton-transform.mjs';

// Native forms store rotation and two scales. Fit the axes while pinning the local pivot exactly.
export function formValue(matrix,pivot){
  const [a,b,c,d]=matrix,theta=Math.atan2(b-c,a+d),cos=Math.cos(theta),sin=Math.sin(theta);
  if(!(a*d-b*c>0&&Number.isFinite(theta)))throw Error('局部投影折叠，请减小角度或检查画幅');
  const scale=[a*cos+b*sin,d*cos-c*sin],move=at(matrix,pivot).map((v,i)=>v-pivot[i]);
  return {move,angle:degrees(theta),scale};
}
