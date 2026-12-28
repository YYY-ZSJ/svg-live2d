// 手型参数作用于掌局部坐标。限制近似适配范围，整体尺寸由肘腕定位的 scale 处理。
const ranges={palm:[.85,1.06],width:[.9,1.1],digits:[.85,1.06],depth:[.84,1.16]}
export function proportions(input){
  if(input===undefined)return
  if(!input||typeof input!=='object'||Array.isArray(input))throw Error('shape 需要比例对象')
  for(const [key,value] of Object.entries(input)){
    if(!Object.hasOwn(ranges,key))throw Error('未知手型字段 '+key)
    const [lo,hi]=ranges[key]
    if(!Number.isFinite(value)||value<lo||value>hi)throw Error('shape.'+key+' 应在 '+lo+' 到 '+hi+' 之间')
  }
  return input
}

export function resizeHand(base,input){
  if(!input)return base
  const {palm=1,width=1,digits=1,depth=1}=proportions(input)
  if([palm,width,digits,depth].every(x=>x===1))return base
  // 先在原握持空间解算接触，再在翻掌之前将同一截面上的点一起映射。
  // X 单调，两个横向系数为正。折回掌心的指尖与它接触的掌面共享映射。
  const knuckle=base.joints[2][0][0],wristSpan=base.bases[0][0]
  function fit([x,y,z]){
    if(x<=0)return [x,y,z]
    const t=Math.min(1,x/wristSpan),w=t*t*(3-2*t)
    const along=palm*Math.min(x,knuckle)+digits*Math.max(0,x-knuckle)
    return [along,y*(1+w*(width-1)),z*(1+w*(depth-1))]
  }
  return {...base,fit}
}
