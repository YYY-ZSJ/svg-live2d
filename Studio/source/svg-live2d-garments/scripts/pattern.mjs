function keys(obj,names){
  if(!obj||typeof obj!=='object'||Array.isArray(obj))throw Error('缺少纸样对象')
  for(const k of Object.keys(obj))if(!names.includes(k))throw Error('未知字段 '+k)
  for(const k of names)if(!Object.hasOwn(obj,k))throw Error('缺少字段 '+k)
}
function dimensions(part,ranges){
  keys(part,Object.keys(ranges))
  for(const [key,[min,max]] of Object.entries(ranges)){
    const value=part[key]
    if(!Number.isFinite(value)||value<min||value>max)throw Error(key+' 须在 '+min+' 与 '+max+' 之间')
  }
}
export function pattern(data){
  keys(data,['name','sleeve','skirt','colors'])
  const {name,sleeve,skirt,colors}=data
  if(typeof name!=='string'||!name.trim()||name.length>60)throw Error('纸样名称无效')
  // 输入单位任意。只用相对尺寸判断是否适合这两类版型。
  const root=sleeve?.rootRadius,waist=skirt?.waistHalf
  dimensions(sleeve,{rootRadius:[.1,1e4],length:[3*root,8*root],openingRadius:[1.25*root,3.5*root],
    slant:[.08,.35],gather:[0,.36]})
  if(sleeve.openingRadius>sleeve.length*.75)throw Error('袖口半径相对袖长过大，需重新打版')
  dimensions(skirt,{waistHalf:[.1,1e4],hemHalf:[1.25*waist,3.2*waist],frontLength:[1.2*waist,4*waist],
    backLength:[skirt.frontLength,6*waist],opening:[.25,.87],pleats:[3,12]})
  if(!Number.isInteger(skirt.pleats))throw Error('pleats 须为整数')
  keys(colors,['cloth','lining','trim','thread','edge','body'])
  for(const c of Object.values(colors))if(typeof c!=='string'||!/^#[\da-f]{6}$/i.test(c))throw Error('颜色请用 #RRGGBB')
  return data
}
