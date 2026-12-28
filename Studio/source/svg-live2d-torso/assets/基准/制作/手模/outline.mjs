import {armEnd,nailBit,armRadius} from './depth.mjs'
import {curve,point} from './curves.mjs'

// 一个可见边界只描一次。分叉从端点开始走，余下的是闭合的指缝或甲面。
export function graph(){
  const map=new Map()
  function link(a,b){
    let edges=map.get(a)
    if(!edges){edges=[];map.set(a,edges)}
    edges.push(b)
  }
  return {
    edge(a,b){link(a,b);link(b,a)},
    lines(emit){
      function walk(i){
        const ids=[i]
        do{
          const j=map.get(i).pop(),adjacent=map.get(j)
          adjacent.splice(adjacent.indexOf(i),1)
          if(j===ids[0])return emit(ids,true)
          ids.push(j);i=j
        }while(map.get(i).length)
        emit(ids,false)
      }
      for(const [a,adj] of map)if(adj.length%2)walk(a)
      for(const [a,adj] of map)while(adj.length)walk(a)
    }
  }
}

// 用相邻可见点在未弯曲手模上的距离找分指线。连续掌肉不会出现贴图接缝。
function contact(i,j,{along,across,depth,near}){
  if(along[i]<-28&&along[j]<-28)return false
  if(Math.abs(near[i]-near[j])>=4)return true
  const x=along[i]-along[j],y=across[i]-across[j],z=depth[i]-depth[j]
  return x*x+y*y+z*z>30
}

function boundaries(grid,box){
  const {width:w,owner}=grid
  const skin=graph(),ink=graph(),nails=graph()
  function border(i,j,k){
    const a=owner[i],b=owner[j]
    if(!a&&!b)return
    if((a^b)&nailBit)nails.edge(i,k)
    if(!a||!b){skin.edge(i,k);return}
    if(contact(i,j,grid))ink.edge(i,k)
  }
  for(let y=box.y;y<=box.endY;y++){
    for(let i=y*w+box.x,end=y*w+box.endX;i<=end;i++){
      border(i,i-1,i+w)
      border(i,i-w,i+1)
    }
  }
  return {skin,ink,nails}
}

// 取两条前臂切线之间的长弧，向上延续至肘部。手掌与手臂由同一条闭合曲线绘制。
function toArm(pts,cut){
  const at=pts.findIndex(([x])=>x<armEnd+4)
  if(at<0)return
  const path=pts.slice(at).concat(pts.slice(0,at)).filter(([x])=>x>=cut)
  if(path[0][1]>0)path.reverse()
  return path.map(([x,y])=>x<-33?[x,.024*x+Math.sign(y)*armRadius(x)]:[x,y])
}

function area(pts){
  let sum=0,prev=pts.at(-1)
  for(const p of pts){
    sum+=prev[0]*p[1]-p[0]*prev[1]
    prev=p
  }
  return Math.abs(sum)*.5
}

// 宽度小于双侧线宽的窄缝退成一笔，不让两圈描边叠成一个墨点。
function narrowGap(pts){
  let a=pts[0],b=a
  for(let k=0;k<2;k++){
    let best=0
    a=b
    for(const p of pts){
      const length=(p[0]-a[0])**2+(p[1]-a[1])**2
      if(length>best){b=p;best=length}
    }
  }
  const span=Math.hypot(b[0]-a[0],b[1]-a[1])
  if(area(pts)>span*2.75)return null
  return span<3.2?'':'M'+point(a)+'L'+point(b)
}

// 甲缘留白。掠过指尖、只剩很小一角时，避免画出一颗白点。
function nail(pts,scale){
  const size=area(pts)
  if(size<9)return ''
  let x=0,y=0
  for(const p of pts){x+=p[0];y+=p[1]}
  x/=pts.length;y/=pts.length
  const f=Math.min(.77,.58+size/205)
  const inner=pts.map(([u,v])=>[x+(u-x)*f,y+(v-y)*f])
  return curve(inner,true,Math.round(scale*1.14),.18)
}

export function contours(grid,box,cut=armEnd+5){
  const {width:w,scale,x0,y0}=grid
  const xy=i=>[(i%w-.5-x0)/scale,((i/w|0)-.5-y0)/scale]
  const {skin,ink,nails}=boundaries(grid,box)
  let arm='',holes='',lines='',tips=''
  const r=Math.round(scale*1.45)
  skin.lines((ids,loop)=>{
    if(ids.length<scale*7)return
    const pts=ids.map(xy)
    const path=toArm(pts,cut)
    if(path)arm=curve(path,false,r,.24,true)
    else if(loop){
      const mark=narrowGap(pts)
      if(mark===null)holes+=curve(pts,true,r)
      else lines+=mark
    }
  })
  ink.lines((ids,loop)=>{
    if(ids.length>=scale*7.2)lines+=curve(ids.map(xy),loop,r)
  })
  nails.lines((ids,loop)=>{
    if(loop&&ids.length>=scale*14.5)tips+=nail(ids.map(xy),scale)
  })
  if(!arm)throw Error('找不到腕部连接')
  return {arm,holes,lines,tips}
}
