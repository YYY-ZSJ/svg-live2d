// 每行是袖口朝向、贴臂一边的宽与长、下垂一边的宽与长、露出小臂处的长度。
// 两侧随重力换位。竖直举手时两边都向肘部堆叠。
const drape=[
  [0,   96,267, 96,267,191],
  [34,  70,204,140,316,183],
  [62,  60,194,188,245,182],
  [90,  57,187,213,149,176],
  [118, 54,164,187, 72,152],
  [146, 53,128,136, 38,126],
  [164, 59,116,108, 42,114],
  [180, 82, 78, 82, 78,107]
]
export function fabric(angle){
  const a=((angle+540)%360)-180
  const i=drape.findIndex((row,i)=>i&&row[0]>=Math.abs(a))
  const l=drape[i-1],r=drape[i],k=(Math.abs(a)-l[0])/(r[0]-l[0])
  const [,near,short,far,long,mid]=l.map((v,j)=>v+(r[j]-v)*k)
  return (s,t)=>{
    if(t<=0)return [47*s,180*t]
    const down=s*a<0
    const width=down?far:near,end=down?long:short
    const u=47+((width-47)*Math.min(1,t)**1.36)
    const v=(mid+(end-mid)*Math.min(1,Math.abs(s))**1.9)*Math.min(1,t)
    return [s*u,v+Math.max(0,t-1)*173]
  }
}
