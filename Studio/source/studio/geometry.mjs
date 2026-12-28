// Matrices act on SVG column points. mul(a,b) applies b first.
export const unit = [1,0,0,1,0,0];
export const rad = degrees => degrees * Math.PI/180;
export const at = (m,p) => [m[0]*p[0]+m[2]*p[1]+m[4],m[1]*p[0]+m[3]*p[1]+m[5]];
export const triangleFrame=([a,b,c])=>[b[0]-a[0],b[1]-a[1],c[0]-a[0],c[1]-a[1],...a];
export function mul(a,b) {
  return [a[0]*b[0]+a[2]*b[1],a[1]*b[0]+a[3]*b[1],a[0]*b[2]+a[2]*b[3],a[1]*b[2]+a[3]*b[3],
    a[0]*b[4]+a[2]*b[5]+a[4],a[1]*b[4]+a[3]*b[5]+a[5]];
}
export function invert([a,b,c,d,e,f]) {
  const k=a*d-b*c;
  if (Math.abs(k)<1e-9) throw Error('局部坐标系退化');
  return [d/k,-b/k,-c/k,a/k,(c*f-d*e)/k,(b*e-a*f)/k];
}
export function around(p, a,b,c,d) {
  return [a,b,c,d,p[0]*(1-a)-p[1]*c,p[1]*(1-d)-p[0]*b];
}
export function rotate(p,angle) {
  const c=Math.cos(rad(angle)), s=Math.sin(rad(angle));
  return around(p,c,s,-s,c);
}
// Local weak perspective: exact affine projection of the authored plane, depth scale sampled at its center.
export function surfaceMatrix(proxy, surface, pose) {
  const yaw=rad(pose[proxy.yaw]), pitch=rad(pose[proxy.pitch]);
  if (!yaw && !pitch) return unit;
  const cy=Math.cos(yaw), sy=Math.sin(yaw), cp=Math.cos(pitch), sp=Math.sin(pitch);
  const [cx,cy0]=proxy.origin, [x,y]=surface.center, [sx,sz]=surface.slope, z=surface.depth;
  const x0=x-cx, y0=y-cy0, rz=-sy*x0+cy*z;
  const k=proxy.focal/(proxy.focal-(sp*y0+cp*rz-z));
  const a=k*(cy+sy*sx), c=k*sy*sz, b=k*sp*(sy-cy*sx), d=k*(cp-sp*cy*sz);
  return [a,b,c,d,cx+k*(cy*x0+sy*z)-a*x-c*y,cy0+k*(cp*y0-sp*rz)-b*x-d*y];
}
// A single rest-bound shear preserves the complete cross-section through the hair root.
// In this limited range a plane carries paint and clips exactly, with no curve resampling.
export function strandMatrix(strand, yaw,pitch) {
  const [x,y]=strand.root, ux=strand.tip[0]-x, uy=strand.tip[1]-y, length=Math.hypot(ux,uy);
  if (!length) return unit;
  const ax=ux/length, ay=uy/length, k=rad(yaw*strand.yawGain+pitch*strand.pitchGain);
  return around(strand.root,1-k*ay*ax,k*ax*ax,-k*ay*ay,1+k*ax*ay);
}
export const mix = (a,b,t)=>a+(b-a)*t;
export function smooth(x) {const t=Math.max(0,Math.min(1,x));return t*t*(3-2*t);}
export function closedLidMatrix(anchors) {
  const [[x,y,Y],[x1,y1,Y1],[x2,y2,Y2]]=anchors;
  const a=x1-x,b=y1-y,c=x2-x,d=y2-y, det=a*d-b*c;
  if (!det) throw Error('眼睑关键点共线');
  const k=((Y1-Y)*d-b*(Y2-Y))/det, s=(a*(Y2-Y)-c*(Y1-Y))/det;
  return [1,k,0,s,0,Y-k*x-s*y];
}
