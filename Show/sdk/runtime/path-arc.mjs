// SVG endpoint-to-center conversion, including automatic enlargement of small radii.
export function centerArc(seg){
  let [rx,ry,rotation,large,sweep]=seg.arc;
  const [x0,y0]=seg.from,[x1,y1]=seg.end;
  if(!rx||!ry||(x0===x1&&y0===y1))return null;
  const phi=rotation*Math.PI/180,c=Math.cos(phi),s=Math.sin(phi),dx=(x0-x1)/2,dy=(y0-y1)/2;
  const xp=c*dx+s*dy,yp=-s*dx+c*dy,scale=Math.max(1,Math.hypot(xp/rx,yp/ry));rx*=scale;ry*=scale;
  const u=xp/rx,v=yp/ry,r=u*u+v*v,k=(large===sweep?-1:1)*Math.sqrt(Math.max(0,1/r-1));
  const ox=k*rx*v,oy=-k*ry*u,cx=(x0+x1)/2+c*ox-s*oy,cy=(y0+y1)/2+s*ox+c*oy;
  const start=Math.atan2((yp-oy)/ry,(xp-ox)/rx);
  let extent=Math.atan2((-yp-oy)/ry,(-xp-ox)/rx)-start;
  if(sweep&&extent<0)extent+=Math.PI*2;
  if(!sweep&&extent>0)extent-=Math.PI*2;
  return {rx,ry,c,s,cx,cy,start,extent};
}
export function pointOnArc({rx,ry,c,s,cx,cy,start,extent},t){
  const a=start+extent*t,x=rx*Math.cos(a),y=ry*Math.sin(a);
  return [cx+c*x-s*y,cy+s*x+c*y];
}
