import hand from './v28/手模/shape.json' with {type:'json'}
import {handMesh} from './v28/手模/surface.mjs'
import {knuckles,fingerRegions,fingerWash} from './v28/手模/knuckles.mjs'
import {gestures} from './v28/手模/controls.mjs'
import {subdivision} from './v28/手模/subdivide.mjs'
import {depthSurface} from './v28/手模/depth.mjs'

const bases=hand.joints.map((chain,i)=>chain[i===0?1:0])
const radius=12 // 仅用于 V28 量体网格，按静止面毫米划定掌指关节周边。

function inspect(ctx,grid,box,paths,report){
  const {width,height,scale,x0,y0,owner,along,across,depth}=grid
  ctx.setTransform(1,0,0,1,0,0)
  ctx.clearRect(0,0,width,height)
  ctx.setTransform(scale,0,0,scale,x0+.5,y0+.5)
  for(const d of paths)if(d){
    if(!d.endsWith('Z')||/NaN|Infinity/.test(d))throw Error('指间色阶未闭合')
    ctx.fill(new Path2D(d),'evenodd')
  }
  const pixels=ctx.getImageData(0,0,width,height).data
  for(let y=box.y;y<=box.endY;y++)for(let x=box.x;x<=box.endX;x++){
    const j=y*width+x
    if(owner[j]!==1)continue
    const tinted=pixels[j*4+3]>0
    if(tinted)report.colored++
    for(const [k,[a,b,c]] of bases.entries()){
      const d=(along[j]-a)**2+(across[j]-b)**2+(depth[j]-c)**2
      if(d>=radius*radius)continue
      report.protected[k]++
      if(tinted)report.hits[k]++
    }
  }
}

// 独立手模以同一套指骨和可见面算法生成路径。栅格仅用于检查实际闭合路径的抗锯齿边界。
export async function run(panel){
  panel.hidden=false
  try{
    const surface=subdivision(hand),grid=depthSurface(2)
    const {width,height,scale,x0,y0,owner,digit,near}=grid
    const skin={width,height,x0:-x0/scale,y0:-y0/scale,scale,ink:owner,digit,depth:near,skin:1}
    const ctx=document.createElement('canvas')
    ctx.width=width;ctx.height=height
    const pen=ctx.getContext('2d',{willReadFrequently:true})
    surface.digits=fingerRegions(hand,surface)
    const report={poses:0,protected:Array(5).fill(0),hits:Array(5).fill(0),colored:0}
    for(const [label,values] of gestures){
      panel.textContent='正在检查掌指留白 · '+label
      await new Promise(requestAnimationFrame)
      for(const tilt of [-40,0,40])for(let turn=-135;turn<=180;turn+=45){
        const mesh=handMesh(hand,{...values,tilt,turn,wrist:0})
        const box=grid.paint(surface.positions(mesh.vertices),surface)
        const frames=knuckles(mesh),targets=mesh.bones.flatMap(({joints},i)=>joints.slice(i?1:2,3).map(mesh.project))
        if(frames.length!==9||frames.some(({axes:[p]},i)=>p.some((v,k)=>v!==targets[i][k])))throw Error('指间锚点错位')
        inspect(pen,grid,box,fingerWash(skin,frames),report)
        report.poses++
      }
    }
    const ok=report.poses===192&&report.colored>0&&report.protected.every(v=>v>0)&&report.hits.every(v=>v===0)
    panel.textContent=JSON.stringify(report,null,2)
    panel.dataset.result=ok?'pass':'fail'
  }catch(e){
    panel.textContent=e.stack
    panel.dataset.result='error'
  }
}
