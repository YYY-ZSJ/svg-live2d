import {validateHeights} from './height.mjs'
import base from './sections.json' with {type:'json'}
import {center,sockets} from '../动作/joints.mjs'
import {shoulderX,chestHeight} from './spine.mjs'
import {mix} from '../手模/skeleton.mjs'

export const stationTable=base.map(row=>row.slice(0,4))
const hipHeight=sockets.R[1]
const hipX=sockets.R[0]-center
const atHeight=(rows,y)=>rows.find(row=>row[0]===y)
const sizeAt=(rows,y)=>atHeight(rows,y)[1]
const positive=n=>Number.isFinite(n)&&n>0

// 已知站位插入实测值。相邻站位之间插值宽、深的比例和中心线的位移，保留原有收放。
function factors(levels){
  if(!Array.isArray(levels)||levels.length<2)throw Error('levels 至少需要两个站位')
  const keys=[]
  for(const row of levels){
    if(!Array.isArray(row)||row.length!==4)throw Error('每一行按 [高度, 半宽, 半深, 中心前移] 填写')
    const [y,w,d,z]=row,source=atHeight(base,y)
    if(!source)throw Error('未知站位 '+y+'，可选值 '+base.map(r=>r[0]).join('、'))
    if(keys.length&&y<=keys.at(-1)[0])throw Error('站位的 Y 值应从颈部到髋下递增，不能重复')
    if(!(positive(w)&&positive(d)&&Number.isFinite(z)))throw Error('宽深需为正数，偏移需为有限数，站位 '+y)
    keys.push([y,w/source[1],d/source[2],z-source[3]])
  }
  if(keys[0][0]>base[0][0])keys.unshift([base[0][0],1,1,0])
  if(keys.at(-1)[0]<base.at(-1)[0])keys.push([base.at(-1)[0],1,1,0])
  return keys
}

function station([y,w,d,z,...shape],keys){
  const j=keys.findIndex((row,i)=>i>0&&row[0]>=y),a=keys[j-1],b=keys[j]
  const value=k=>mix(a[k],b[k],(y-a[0])/(b[0]-a[0]))
  return [y,w*value(1),d*value(2),z+value(3),...shape]
}

// 在真实截面上核对关节是否在体内，避免深度偏移后仅凭半宽放置。
function encloses([,w,d,center,...ring],x,z){
  const n=ring.length/2
  let inside=false
  for(let i=0,j=n-1;i<n;j=i++){
    const a=ring[i*2+1]*d+center,b=ring[j*2+1]*d+center
    if((a>z)===(b>z))continue
    const hit=mix(ring[2*i],ring[2*j],(z-a)/(b-a))*w
    if(x<hit)inside=!inside
  }
  return inside
}

export function measure(input){
  if(input===undefined)return null
  if(!input||typeof input!=='object'||Array.isArray(input))throw Error('量体文件应为 JSON 对象')
  for(const k of Object.keys(input)){
    if(!['levels','shoulderHalf','hipHalf','heights'].includes(k))throw Error('未知量体项 '+k)
  }
  const keys=factors(input.levels)
  const exact=new Map(input.levels.map(line=>[line[0],line]))
  const rows=base.map(row=>{
    const measured=exact.get(row[0])
    return measured?[...measured,...row.slice(4)]:station(row,keys)
  })
  function socket(y,original,z,key){
    const width=sizeAt(rows,y)
    const n=Object.hasOwn(input,key)?input[key]:original*width/sizeAt(base,y)
    if(!positive(n)||n>=width)throw Error(key+' 应为小于该处半宽 '+width+' 的正数')
    if(!encloses(atHeight(rows,y),n,z))throw Error(key+' 已超出躯干截面，请核对中心前移和半深')
    return n
  }
  return {rows,heights:validateHeights(input.heights),shoulderHalf:socket(chestHeight,shoulderX,-1,'shoulderHalf'),hipHalf:socket(hipHeight,hipX,0,'hipHalf')}
}
