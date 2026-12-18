import {readFileSync,writeFileSync} from 'node:fs'
import {parseArgs} from 'node:util'
import {field} from './field.mjs'
import {validPaint} from './layers.mjs'

function basis(points){
  if(!Array.isArray(points)||points.length!==2||
     !points.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)))
    throw Error('每张图给两点 [[x0,y0],[x1,y1]]')
  const [[x,y],[u,v]]=points,r=Math.hypot(u-x,v-y)
  if(!Number.isFinite(r)||r===0)throw Error('参考点不可重合')
  return {x,y,r,a:(u-x)/r,b:(v-y)/r}
}

// 将笔迹放在两锚点的局部基底中，再以目标图的基底展开。镜像只翻横向。
function fit({source,target,mirror=false}){
  if(typeof mirror!=='boolean')throw Error('mirror 必须是布尔值')
  const s=basis(source),t=basis(target),scale=t.r/s.r,sign=mirror?-1:1
  function vector(x,y){
    const along=x*s.a+y*s.b,across=sign*(y*s.a-x*s.b)
    return [along*t.a-across*t.b,along*t.b+across*t.a]
  }
  function point([x,y]){
    const [u,v]=vector(x-s.x,y-s.y)
    return [t.x+scale*u,t.y+scale*v]
  }
  function box([x,y,w,h]){
    const corners=[[x,y],[x+w,y],[x,y+h],[x+w,y+h]].map(point)
    const xs=corners.map(p=>p[0]),ys=corners.map(p=>p[1])
    const l=Math.min(...xs),top=Math.min(...ys)
    return [l,top,Math.max(...xs)-l,Math.max(...ys)-top]
  }
  function mark(m){
    if(m.kind==='arc')return {...m,from:point(m.from),to:point(m.to),
      radius:m.radius*scale,bow:(m.bow??0)*scale*sign}
    return {...m,center:point(m.center),axis:vector(...m.axis),halfWidth:m.halfWidth*scale}
  }
  return region=>({...region,marks:region.marks.map(mark),pitch:region.pitch*scale,box:box(region.box)})
}

export function register(map,spec){
  const move=fit(spec),{overrides={}}=spec
  if(!Array.isArray(map.regions)||!map.regions.length)throw Error('缺少 regions')
  for(const id of Object.keys(overrides)){
    if(!map.regions.some(r=>r.id===id))throw Error('找不到区域 '+id)
  }
  return {regions:map.regions.map(region=>{
    const opts=Object.hasOwn(overrides,region.id)?overrides[region.id]:{}
    for(const k of Object.keys(opts)){
      if(!['clip','allow','color','gain'].includes(k))throw Error('未知覆盖项 '+k)
    }
    const r={...move(region),...opts}
    validPaint(r)
    field(r)
    return r
  })}
}

if(import.meta.main){
  const {values:{map,fit:spec,out}}=parseArgs({options:{map:{type:'string'},fit:{type:'string'},out:{type:'string'}}})
  if(!map||!spec||!out)throw Error('用法 node register.mjs --map 原标记.json --fit 对位.json --out 新标记.json')
  const read=f=>JSON.parse(readFileSync(f,'utf8').replace(/^\uFEFF/,''))
  writeFileSync(out,JSON.stringify(register(read(map),read(spec)),null,2)+'\n',{flag:'wx'})
}
