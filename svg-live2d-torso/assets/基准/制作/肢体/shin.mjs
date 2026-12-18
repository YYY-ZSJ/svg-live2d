// 对穿靴时的连续腿面沿画面逐行求最外侧交点。深度折叠或露趾时仍用三角面深度。
import {curve} from '../手模/curves.mjs'

export function shinEdge(mesh,place){
  const {vertices,faces}=mesh
  let low=Infinity,high=-Infinity
  for(const p of vertices){low=Math.min(low,p[1]);high=Math.max(high,p[1])}
  const n=Math.ceil((high-low)/2),step=(high-low)/n
  const left=new Float32Array(n).fill(Infinity),right=new Float32Array(n).fill(-Infinity)
  for(const f of faces){
    for(let j=0;j<f.length;j++){
      // 网格的相邻面共边、绕向相反。每条边只取一遍。
      const a=vertices[f[j]],b=vertices[f[(j+1)%f.length]]
      if(a[1]>=b[1])continue
      const first=Math.ceil((a[1]-low)/step-.5),end=Math.floor((b[1]-low)/step-.5)
      const dx=(b[0]-a[0])/(b[1]-a[1])
      let x=a[0]+(low+step*(first+.5)-a[1])*dx
      for(let i=first;i<=end;i++,x+=step*dx){
        if(x<left[i])left[i]=x
        if(x>right[i])right[i]=x
      }
    }
  }
  const row=(x,i)=>place([x,low+step*(i+.5),0])
  const outline=[]
  for(let i=0;i<n;i++)outline.push(row(left[i],i))
  for(let i=n-1;i>=0;i--)outline.push(row(right[i],i))
  return curve(outline,true,3,.21)
}
