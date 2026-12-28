// Clip in the enclosing triangle's barycentric coordinates. Intersections carry
// the inner UV through every cut, including cuts introduced by earlier cages.
export const nearEdge=1e-10;
const side=(p,k)=>k===2?1-p[0]-p[1]:p[k];
function clip(poly,n,out,k){
  let a=poly[n-1],d=side(a,k),count=0;
  for(let i=0;i<n;i++){
    const b=poly[i],e=side(b,k);
    if((d>nearEdge&&e< -nearEdge)||(e>nearEdge&&d< -nearEdge)){
      const p=out[count++],t=d/(d-e);
      for(let j=0;j<4;j++)p[j]=a[j]+(b[j]-a[j])*t;
    }
    if(e>=-nearEdge){
      const p=out[count++];
      p[0]=b[0];p[1]=b[1];p[2]=b[2];p[3]=b[3];
    }
    a=b;d=e;
  }
  return count;
}

export function transform(out,m,p){
  out[0]=m[0]*p[0]+m[2]*p[1]+m[4];
  out[1]=m[1]*p[0]+m[3]*p[1]+m[5];
}

// A triangle clipped by three half planes has at most six vertices.
export const polygon=()=>Array.from({length:6},()=>[0,0,0,0]);
export function intersect(a,b,inverse,local,indices,uv,first){
  for(let j=0;j<3;j++){
    const i=indices[first+j],p=a[j];
    transform(p,inverse,local[i]);
    p[2]=uv[i][0];p[3]=uv[i][1];
  }
  let n=clip(a,3,b,0);
  if(n>=3)n=clip(b,n,a,1);
  return n>=3?clip(a,n,b,2):0;
}
