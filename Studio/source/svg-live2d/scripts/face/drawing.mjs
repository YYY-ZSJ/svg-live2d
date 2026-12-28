export const clamp=(x,lo=0,hi=1)=>Math.max(lo,Math.min(hi,x))
export function group(id,body,transform=''){
  return '<g id="'+id+'"'+(transform?' transform="'+transform+'"':'')+'>'+body+'</g>'
}
export function path(d,fill,stroke='none',weight=1.4){
  return '<path d="'+d+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+weight+'"/>'
}
export function oval(x,y,w,h,color){
  return '<ellipse cx="'+x+'" cy="'+y+'" rx="'+w+'" ry="'+h+'" fill="'+color+'"/>'
}
export function design(data){
  const ranges={faceWidth:[176,226],chin:[82,106],eyeSpacing:[72,95],
    eyeWidth:[38,56],eyeY:[-1,11],bangLength:[.8,1.08],sideLength:[.66,1.25]}
  for(const [k,r] of Object.entries(ranges)){
    if(!Number.isFinite(data[k])||data[k]<r[0]||data[k]>r[1])throw Error(k+' 须在 '+r.join(' 至 ')+' 之间')
  }
  if(data.eyeSpacing+data.eyeWidth>data.faceWidth*.77)throw Error('外眼角过于接近轮廓')
  const colors=['ink','hair','deep','light','skin','blush','iris','gem','coat']
  for(const k of colors)if(typeof data.colors?.[k]!=='string'||!/^#[\da-f]{6}$/i.test(data.colors[k]))throw Error(k+' 须填 #RRGGBB')
  for(const k of Object.keys(data.colors))if(!colors.includes(k))throw Error('未知配色 '+k)
  if(typeof data.name!=='string'||data.name.length>40||!data.name.trim())throw Error('请指定短名称')
  for(const k of Object.keys(data))if(!['name','colors',...Object.keys(ranges)].includes(k))throw Error('未知参数 '+k)
  return data
}
