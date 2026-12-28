import {assembly,modes} from '../assets/基准/制作/衣装/scene.mjs'
import {orient,plot,extent,svgFile,focus} from '../assets/基准/制作/衣装/vector.mjs'
import {garmentObj,fabrics,mtlName} from '../assets/基准/制作/衣装/export.mjs'
import {poseDraft} from '../assets/基准/制作/动作/score.mjs'
import {frontLayers} from './layers.mjs'
import {chart} from './measure-chart.mjs'
import baseRows from '../assets/基准/制作/衣装/sections.json' with {type:'json'}

const angles=[0,-45,-90,-135,180,135,90,45]
const round=xyz=>xyz.map(x=>+x.toFixed(6))
function anchors({rig}){
  return {
    坐标:'母版局部 X 向右，Y 向下，Z 朝前。正面画稿 X 加 465。L 是画面左、角色右。',
    脊柱:[350,447,526,632,702,798].map(y=>round(rig.point(0,y,0))),
    肩窝:Object.fromEntries(['L','R'].map(s=>[s,round(rig.shoulderAt(s))])),
    髋心:Object.fromEntries(['L','R'].map(s=>[s,round(rig.hipAt(s))]))
  }
}

// 所有方位使用同一中心、同一比例。先量足最大宽度，避免侧面被自动放大。
function atlas(model,mode,render,save){
  let radius=0,top=Infinity,bottom=-Infinity
  const {hipX,hipY}=model.rig.p
  for(const part of model.parts)for(const [x,y,z] of part.vertices){
    radius=Math.max(radius,Math.hypot(x-hipX,z))
    top=Math.min(top,y-hipY)
    bottom=Math.max(bottom,y-hipY)
  }
  const pad=Math.max(radius*2,bottom-top)*.045
  const views=[]
  const box=[-radius-pad,top-focus[mode]-pad,2*(radius+pad),bottom-top+2*pad]
  for(const yaw of angles){
    const {parts}=orient(model,yaw,0,mode)
    const body=render(parts)
    save('八视图/'+modes[mode]+'/'+yaw+'度.svg',svgFile(body,box))
    views.push({yaw,body,box})
  }
  return views
}

function overview(title,views){
  const cards=views.map(({yaw,body,box},i)=>{
    const x=36+i%4*372,y=99+Math.floor(i/4)*483
    const art=body.replaceAll('id="','id="view'+i+'-')
    return '<g transform="translate('+x+' '+y+')">'+
      '<rect width="356" height="467" rx="18" fill="#293e56"/>'+
      '<svg x="10" y="13" width="336" height="406" viewBox="'+box.join(' ')+'">'+art+'</svg>'+
      '<text x="22" y="444" font-size="18" fill="#a8bfd8">0'+(i+1)+'</text>'+
      '<text x="333" y="444" font-size="19" fill="#ffda97" text-anchor="end">'+yaw+'°</text></g>'
  })
  return '<svg xmlns="http://www.w3.org/2000/svg" width="1544" height="1086" viewBox="0 0 1544 1086" font-family="Segoe UI,Microsoft YaHei,sans-serif">'+
    '<rect width="1544" height="1086" fill="#102036"/>'+
    '<text x="42" y="63" fill="#fff2db" font-size="32">'+title+'　/　八视图</text>'+
    '<text x="1500" y="60" text-anchor="end" font-size="18" fill="#aac4db">同一姿势　·　等比正交投影　·　每格转 45°</text>'+
    cards.join('')+'</svg>'
}

export function drawings({view,size,allAngles},save){
  const render=plot(3)
  const selected=size?['form']:[...new Set(['form','chest','fit',view.mode])]
  save('躯干观察.motion.json',poseDraft(view.pose,'outfit')+'\n')
  save('量体图.svg',chart(size))
  save('立体/'+mtlName,fabrics())
  save('立体/sections.json',JSON.stringify(size?.rows??baseRows))
  if(!size)save('矢量/站姿上衣分层.svg',frontLayers().svg)
  const show=size?'form':'chest'
  for(const mode of selected){
    const model=assembly(view.pose,mode,size)
    const {parts}=view.yaw||view.pitch?orient(model,view.yaw,view.pitch,mode):model
    if(mode==='form')save('接点.json',JSON.stringify(anchors(model),null,2)+'\n')
    save('矢量/'+modes[mode]+'.svg',svgFile(render(parts),extent(parts,.8)))
    save('立体/'+modes[mode]+'.obj',garmentObj(model.parts))
    if(!allAngles)continue
    const views=atlas(model,mode,render,save)
    if(mode===show)save('八视图.svg',overview(modes[show],views))
  }
}
