import assert from 'node:assert/strict'
export function linkAnkle({skin:[shin,foot]},order){
  // 小腿末圈有时会循环换位。按脚的固定顶点编号对齐，防止形态键在同一踝口间扭转。
  const start=shin.vertices.length-foot.rim.length
  const ids=shin.vertices.slice(start).map(p=>foot.vertices.indexOf(p))
  if(ids.includes(-1)){
    // 左侧镜像后的两个对象有各自的坐标数组。
    const source=new Map(foot.rim.map(i=>[foot.vertices[i].join(','),i]))
    for(let j=0;j<ids.length;j++)ids[j]=source.get(shin.vertices[start+j].join(','))
  }
  assert.deepEqual(new Set(ids),new Set(foot.rim))
  if(order.length)order.forEach((id,j)=>{shin.vertices[start+j]=foot.vertices[id]})
  else order.push(...ids)
}
