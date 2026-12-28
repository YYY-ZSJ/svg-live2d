import {assembly} from '../衣装/scene.mjs'
import {standing} from '../衣装/poses.mjs'
import {tones} from '../衣装/vector.mjs'
import {vectorize} from '../肢体/vector.mjs'
import {center} from '../动作/joints.mjs'
import {group,line} from './draw.mjs'

// 和衣装台共用裁片、缝点和材质。正投影只在制作时求一次，运行时绑定独立的贝塞尔轮廓。
const pen=vectorize(3)
export function wardrobe(){
  const {parts}=assembly(standing)
  const section=(id,accept=()=>true)=>parts.filter(m=>m.group===id&&accept(m))
  const draw=(pieces,dx=0,dy=0)=>pen(pieces.map(m=>({...m,
    vertices:m.vertices.map(([x,y,z])=>[x+center+dx,y+dy,z])
  })),{inside:false,radius:2.25})
  return {section,draw}
}

function paint(id,d,material,mask){
  const path=line(id,d,...material)
  path[1]['fill-rule']='evenodd'
  if(mask)path[1]['clip-path']='url(#'+mask+'_inside)'
  return path
}
export function paper(id,projection,pigment=3){
  return paint(id,projection.edge,[tones[pigment][0],'#704c4b',1.82])
}
export function patterns({colors},ids,mask){
  return Object.entries(ids).map(([i,id])=>{
    if(!colors[i])throw Error('衣装投影缺层 '+id)
    const ink=+i===15?[tones[i][0],'#c09a7a',1.03]:tones[i]
    return paint(id,colors[i],ink,mask)
  })
}

export function torsoArt({section,draw}){
  const top=draw(section('top',m=>m.vertices.every(p=>p[1]<=642)))
  const collarFront=section('collar').map(m=>({...m,faces:m.faces.filter(f=>f.some(i=>m.vertices[i][2]>0))}))
  const rim=draw(collarFront),crest=draw(section('badge'))
  const drops=draw(section('drop')),waist=draw(section('belt',m=>!m.name.endsWith('腰带交叉')))
  const body=group('body','新版挂颈上衣',group('bodice','织带与公主线',
    paper('body_outline',top),...patterns(top,{5:'tunic_binding',6:'tunic_arch',12:'tunic_folds',15:'tunic_cross'},'body')))
  const collar=group('collar','星扣立领',paper('collar_outline',rim,4),...patterns(rim,{6:'gold_collar'}))
  const drop=group('drop','两枚菱坠',paper('pendant_top',drops,6),...patterns(drops,{7:'pendant_tip'}))
  const badge=group('badge','八芒星胸章',drop,paper('badge_edge',crest,4),
    ...patterns(crest,{5:'badge_sun',6:'badge_seat',7:'badge_star',8:'badge_jade',9:'glint'}))
  const belt=group('belt','折角腰封 · 青玉腰扣',paper('belt_outline',waist,4),
    ...patterns(waist,{5:'buckle_bezel',6:'girdle',7:'buckle_rim',8:'buckle_jade',9:'buckle_glint'}))
  return {body,collar,badge,belt}
}
