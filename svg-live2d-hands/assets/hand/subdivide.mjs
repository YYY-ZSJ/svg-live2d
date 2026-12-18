// 一次 Catmull–Clark。拓扑和插值权重只在装入模板时建立，动画帧仅更新坐标。
export function subdivision(template){
  const nv=template.vertices.length,nf=template.faces.length
  const vertices=Array.from({length:nv},()=>({faces:[],edges:[]}))
  const edges=new Map(),faces=[]
  function edge(a,b,face){
    const index=Math.min(a,b)*nv+Math.max(a,b)
    let e=edges.get(index)
    if(!e){
      e={id:nv+nf+edges.size,a,b,faces:[]};edges.set(index,e)
      vertices[a].edges.push(e);vertices[b].edges.push(e)
    }
    e.faces.push(face)
    return e.id
  }
  const rules=[]
  const make=(id,terms)=>rules.push({id,terms})
  template.faces.forEach((f,i)=>{
    const center=nv+i
    make(center,f.map(k=>[k,1/f.length]))
    const ids=f.map((a,j)=>edge(a,f[(j+1)%f.length],center))
    f.forEach((a,j)=>{
      vertices[a].faces.push(center)
      faces.push([a,ids[j],center,ids[(j+f.length-1)%f.length]])
    })
  })
  for(const e of edges.values()){
    make(e.id,[e.a,e.b,...(e.faces.length===2?e.faces:[])].map(k=>[k,e.faces.length===2?.25:.5]))
  }
  vertices.forEach(({faces:f,edges:e},i)=>{
    const border=e.filter(k=>k.faces.length===1)
    if(border.length){make(i,[[i,1]]);return}
    const n=e.length
    const other=e.map(k=>k.a===i?k.b:k.a)
    make(i,[[i,(n-2)/n],...[...f,...other].map(k=>[k,1/(n*n)])])
  })
  // 原始点和由原始点算出的新点分列，避免边计算边覆盖。
  const count=nv+nf+edges.size
  const index=[],weight=[],offset=[0]
  for(const {terms} of rules){
    for(const [i,w] of terms){index.push(i);weight.push(w)}
    offset.push(index.length)
  }
  const points=Array.from({length:count},()=>[0,0,0])
  function positions(input){
    for(let i=0;i<count;i++){
      let x=0,y=0,z=0
      for(let k=offset[i];k<offset[i+1];k++){
        const j=index[k],p=j<nv?input[j]:points[j],w=weight[k]
        x+=p[0]*w;y+=p[1]*w;z+=p[2]*w
      }
      const q=points[rules[i].id]
      q[0]=x;q[1]=y;q[2]=z
    }
    return points
  }
  const rest=positions(template.vertices).map(p=>p.slice())
  const nails=positions(template.nail.map(v=>[v,0,0])).map(p=>p[0])
  return {positions,faces,rest,nails}
}
