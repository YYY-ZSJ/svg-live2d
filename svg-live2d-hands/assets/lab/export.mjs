import {digits,gesturePatch,namedGesture,gestures,turns} from '../hand/controls.mjs'
import {frame,windowBox,direction,outline,character} from '../hand/frame.mjs'

export function save(name,text,mime='image/svg+xml'){
  const url=URL.createObjectURL(new Blob([text],{type:mime+';charset=utf-8'}))
  const a=document.createElement('a')
  a.href=url;a.download=name;a.click()
  setTimeout(()=>URL.revokeObjectURL(url),5000)
}
function card(side,pose,project){
  const box=windowBox(frame(pose),direction(side))
  return '<svg viewBox="'+box+'" overflow="hidden">'+outline(project(pose),side)+'</svg>'
}
const root=(w,h)=>'<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" viewBox="0 0 '+w+' '+h+'">'
export function pair(poses,project){
  let svg=root(2460,1000)
  for(const side of ['L','R']){
    const x=side==='L'?0:1260
    svg+=card(side,poses[side],project).replace('<svg ','<svg id="hand_'+side+'" x="'+x+'" width="1200" height="1000" ')
  }
  return svg+'</svg>'
}

// 以平伸姿势带回动作台。腕角、翻掌、俯仰和各指曲度均保留原值。
export function motion(poses){
  const pose={hipX:0,hipY:0,waist:0,bow:0,hipRoll:0}
  // 白羽星使的前臂静置向量为 (141,210)，平伸的肩肘合角等于该轴与水平线的夹角。
  const horizontal=90-Math.atan2(141,210)*180/Math.PI
  for(const side of ['L','R']){
    for(const k of ['shrug','depth','step','lift','knee','ankle'])pose[k+side]=0
    const local=poses[side]
    const id=Math.max(0,namedGesture(local))
    Object.assign(pose,gesturePatch(id,side),digits(local,side))
    pose['palm'+side]=Math.max(0,turns.indexOf(local.turn))
    pose['wrist'+side]=local.wrist
    pose['arm'+side]=48
    pose['elbow'+side]=horizontal-pose['arm'+side]
  }
  return JSON.stringify({format:'whitewing-motion',version:1,frames:[{pose,duration:2}]})
}

export const grid={
  turns:[-135,-90,-45,0,45,90,135,180],tilts:[-40,0,40],
  column:405,row:388,top:101,bottom:37
}
export function sampleSheet(project,side,source){
  const name=gestures[namedGesture(source)]?.[0]??'自定义'
  const title=character(side)+'　/　'+name+'　/　腕角 '+source.wrist+'°'
  const tiles=[]
  for(const tilt of grid.tilts)for(const turn of grid.turns){
    const pose={...source,turn,tilt}
    tiles.push({pose,svg:card(side,pose,project),label:turn+'°　'+tilt+'°'})
  }
  return {side,title,tiles}
}
export function sheetSvg({tiles,title},reference=false){
  const {turns,tilts,column:width,row:height,top,bottom}=grid
  const col=turns.length
  let svg=root(width*col,height*tilts.length+top+bottom)+'<rect width="100%" height="100%" fill="#192c42"/>'+
    '<g font-family="Microsoft YaHei UI, sans-serif" font-size="24" fill="#cde2ec">'+
    '<text x="28" y="60" font-size="35" fill="#f9e7c4">'+title+'</text>'+
    '<text x="3210" y="59" text-anchor="end">'+(reference?'白羽星使':'双手模型台')+'　 /　 翻掌　 ·　 俯仰　 /　 V22</text>'
  tiles.forEach(({svg:body,label},i)=>{
    svg+='<g transform="translate('+(10+i%col*width)+' '+(top+Math.floor(i/col)*height)+')">'+
      '<rect width="385" height="368" rx="16" fill="#314c67"/>'+
      body.replace('<svg ','<svg width="385" height="318" ')+
      '<text x="192" y="346" text-anchor="middle">'+label+'</text></g>'
  })
  return svg+'</g></svg>'
}
