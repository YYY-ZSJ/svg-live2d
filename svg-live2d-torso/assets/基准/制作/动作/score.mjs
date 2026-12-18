import {expandHands} from '../手模/controls.mjs'
import {bodyKeys,neutral,bodyChannels,limbChannels,clothChannels} from './joints.mjs'
import {sampleTrack} from './value-curve.mjs'
import {mirrorPose} from './poses.mjs'

export const isHand=k=>/^(hand|palm)[LR]$/.test(k)
export const discrete=k=>isHand(k)||/^shoe[LR]$/.test(k)
export const seconds=x=>Math.round(x*1e5)/1e5
const speed=(a,b)=>(b[1]-a[1])/(b[0]-a[0])
function tangent(a,b){
  return a*b<=0?0:2*a*b/(a+b)
}
// 同方向连过多个姿势时保留速度，换向时减到零。Studio 与跟随页共用同一组曲线。
function smoothKeys(values,duration){
  const first=values[0],last=values.at(-1)
  const cycle=[[last[0]-duration,last[1]],...values,[duration,first[1]]]
  const keys=[]
  for(let i=1;i<cycle.length-1;i++){
    const [x,y]=cycle[i],v=speed(cycle[i],cycle[i+1])
    if(!v){keys.push([x,y,'step']);continue}
    const left=speed(cycle[i-1],cycle[i])
    const right=i===values.length?speed(cycle[1],cycle[2]):speed(cycle[i+1],cycle[i+2])
    const a=tangent(left,v)/(3*v),b=1-tangent(v,right)/(3*v)
    keys.push(a===0&&b===1?[x,y]:[x,y,[1/3,a,2/3,b]])
  }
  keys.push([duration,first[1]])
  return keys
}
function handKeys(values,duration){
  const keys=[[0,values[0][1],'step']]
  for(let i=0;i<values.length;i++){
    const [at,v]=values[i],[end,to]=values[i+1]??[duration,values[0][1]]
    if(v!==to)keys.push([seconds(at+(end-at)*.52),to,'step'])
  }
  return keys
}
export function score(clip,mirror=false){
  const beats=clip.beats.map(([t,p])=>[seconds(t),expandHands(mirror?mirrorPose(p):p)])
  const {duration}=clip,tracks={}
  for(const name of bodyKeys){
    const values=beats.map(([t,p])=>[t,p[name]??neutral[name]])
    const same=values.every(([,v])=>v===values[0][1])
    tracks[name]=same?[values[0]]:(discrete(name)?handKeys:smoothKeys)(values,duration)
  }
  for(const [name,keys] of Object.entries(clip.accents??{})){
    tracks[name]=mirror?keys.map(([t,v,...tail])=>[t,mirrorPose({[name]:v})[name],...tail]):keys
  }
  const entries=Object.entries(tracks)
  const at=t=>Object.fromEntries(entries.map(([k,keys])=>[k,sampleTrack(keys,t)]))
  return {duration,tracks,at}
}

export function mixPosture(from,to,t){
  const f=t*t*(3-2*t),result={}
  for(const k of bodyKeys)result[k]=discrete(k)?(t<.5?from[k]:to[k]):from[k]+(to[k]-from[k])*f
  return result
}
export function posture(values){
  return Object.fromEntries(bodyKeys.map(k=>[k,values[k]??neutral[k]]))
}

export function poseDraft(values,source){
  return JSON.stringify({format:'whitewing-motion',version:1,source,frames:[{pose:posture(values),duration:1.5}]})
}

export function parseDraft(data){
  const ok=data?.format==='whitewing-motion'&&data.version===1&&Array.isArray(data.frames)&&data.frames.length
  if(!ok)throw Error('请选择从动作台保存的 .motion.json')
  return data.frames.map(({pose,duration},i)=>{
    if(!Number.isFinite(duration)||seconds(duration)<.001)throw Error('第 '+(i+1)+' 帧时长无效')
    const clean={}
    pose=expandHands({palmL:0,palmR:0,...pose})
    for(const k of bodyKeys){
      const [,min,max]=bodyChannels[k]
      const v=pose[k]===undefined&&(Object.hasOwn(limbChannels,k.slice(0,-1))||Object.hasOwn(clothChannels,k))?bodyChannels[k][3]:pose[k]
      if(!Number.isFinite(v)||v<min||v>max||(discrete(k)&&!Number.isInteger(v)))
        throw Error('第 '+(i+1)+' 帧参数无效 · '+bodyChannels[k][0])
      clean[k]=v
    }
    return {pose:clean,duration}
  })
}

export function orbitKeys(duration){
  const turns=Math.max(1,Math.round(duration/4))
  const keys=[]
  for(let i=0;i<turns;i++){
    const end=duration*(i+1)/turns
    keys.push([duration*i/turns,0,'linear'],i===turns-1?[end,360]:[end-.001,360,'step'])
  }
  return keys
}
