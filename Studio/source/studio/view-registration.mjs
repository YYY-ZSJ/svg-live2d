import {at} from './geometry.mjs';

// Both observations are SVG user units. Centering keeps image origin offsets out of the fit.
export function registerView(pairs, mode='similarity') {
  const affine=mode==='affine', point=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);
  if(!affine&&mode!=='similarity')throw Error('配准方法应为相似或仿射');
  if(!Array.isArray(pairs)||pairs.length<(affine?3:2)||!pairs.every(p=>point(p?.from)&&point(p?.to)))throw Error('请提供足够的原稿和目标二维对应点');
  const center=key=>[0,1].map(i=>pairs.reduce((s,p)=>s+p[key][i]/pairs.length,0));
  const [x,y]=center('from'),[u,v]=center('to');
  let xx=0,xy=0,yy=0,xu=0,yu=0,xv=0,yv=0;
  for(const p of pairs){
    const dx=p.from[0]-x,dy=p.from[1]-y,du=p.to[0]-u,dv=p.to[1]-v;
    xx+=dx*dx;xy+=dx*dy;yy+=dy*dy;xu+=dx*du;yu+=dy*du;xv+=dx*dv;yv+=dy*dv;
  }
  const span=xx+yy,det=xx*yy-xy*xy;
  if(!(span>0)||affine&&det<=1e-12*span*span)throw Error('参考点重合或过于接近共线，请选择分散的地标');
  let a,b,c,d;
  if(affine){
    a=(yy*xu-xy*yu)/det;c=(xx*yu-xy*xu)/det;
    b=(yy*xv-xy*yv)/det;d=(xx*yv-xy*xv)/det;
  }else{a=d=(xu+yv)/span;b=(xv-yu)/span;c=-b;}
  const matrix=[a,b,c,d,u-a*x-c*y,v-b*x-d*y],scale=a*a+b*b+c*c+d*d;
  if(!matrix.every(Number.isFinite)||!(Math.abs(a*d-b*c)>1e-12*scale))throw Error('对应点投影到退化的目标坐标系');
  const errors=pairs.map(({from,to})=>{const [px,py]=at(matrix,from);return Math.hypot(px-to[0],py-to[1]);});
  return {matrix,errors,max:errors.reduce((a,b)=>Math.max(a,b),0),rms:Math.sqrt(errors.reduce((s,n)=>s+n*n,0)/errors.length)};
}
