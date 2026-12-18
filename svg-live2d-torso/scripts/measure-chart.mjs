import {heightAt} from '../assets/基准/制作/衣装/height.mjs'
import {assembly} from '../assets/基准/制作/衣装/scene.mjs'
import {orient,plot} from '../assets/基准/制作/衣装/vector.mjs'
import {stationTable} from '../assets/基准/制作/衣装/measure.mjs'

const selected=new Map([[369,'颈根'],[420,'肩带'],[447,'肩窝'],[514,'胸廓'],[608,'腰围'],[648,'腰下'],[721,'髂部'],[798,'髋心'],[850,'髋下']])
const baseline=465
const gold='#f7d190',ink='#f7f0e0',muted='#a9bfd1',aqua='#98dfd8'
const format=n=>+n.toFixed(2)
const label=(x,y,value,fill=ink,size=19,anchor='start')=>
  '<text x="'+x+'" y="'+y+'" fill="'+fill+'" font-size="'+size+'" text-anchor="'+anchor+'">'+value+'</text>'
const line=(x,y,x2,y2,color,extra='')=>
  '<path d="M'+[x,y]+'L'+[x2,y2]+'" stroke="'+color+'" '+extra+'/>'
const circle=([x,y],color)=>'<circle cx="'+x+'" cy="'+y+'" r="5.4" stroke="#18334b" stroke-width="2.4" fill="'+color+'"/>'

function view(model,x,yaw,rows,scale){
  const {parts}=orient(model,yaw,0,'form')
  const outline=plot(3)([parts[0]]).replaceAll('id="',yaw?'id="side-':'id="front-')
  const ringSize=(parts[0].vertices.length-2)/rows.length
  const guide=rows.map(([y],i)=>{
    const xs=parts[0].vertices.slice(i*ringSize,(i+1)*ringSize).map(v=>v[0])
    const at=parts[0].vertices[i*ringSize][1]
    return line(Math.min(...xs),at,Math.max(...xs),at,
      selected.has(y)?'#a76d4b':'#d4bab0',selected.has(y)?'stroke-width="1.25"':'stroke-width=".55"')
  }).join('')
  const project=([u,v,w])=>[yaw?w:u,v-585]
  const rig=model.rig
  const sockets=['L','R'].flatMap(side=>[rig.shoulderAt(side),rig.hipAt(side)])
  const dots=(yaw?sockets.slice(0,2):sockets).map(p=>circle(project(p),aqua)).join('')
  const center=line(0,-276,0,285,'#567a85','stroke-dasharray="4 5"')
  return '<g transform="translate('+x+' '+baseline+') scale('+scale+')">'+outline+guide+center+dots+'</g>'
}

function table(rows,heights){
  const cols=[840,1000,1114,1232,1356]
  const header=['部位','Y','半宽','半深','中心 Z'].map((v,i)=>label(cols[i],232,v,muted,18,i?'end':'start')).join('')
  let n=0,body=''
  for(const [y,width,depth,z] of rows){
    if(!selected.has(y))continue
    const h=279+48*n++
    body+=line(840,h+15,1356,h+15,'#344f66')
    body+=[selected.get(y),heightAt(y,heights),width,depth,z].map((v,i)=>
      label(cols[i],h,i?format(v):v,i===1?gold:ink,19,i?'end':'start')).join('')
  }
  return header+body
}

export function chart(size){
  const rows=size?size.rows:stationTable
  const model=assembly({},'form',size)
  const {rig}=model
  const halfSpan=Math.max(...rows.map(([,width,depth,z])=>Math.max(width,depth+Math.abs(z))))
  const scale=Math.min(1.04,156/halfSpan)
  const values=[['肩窝',rig.shoulderAt('R')],['髋心',rig.hipAt('R')]]
  const joints=values.map(([name,[x,y,z]],i)=>
    label(840,743+i*36,name+'中心　( ±'+format(x)+',  '+format(y)+',  '+format(z)+' )',aqua,18)).join('')
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1440 900" width="1440" height="900" font-family="Segoe UI,Microsoft YaHei,sans-serif">'+
    '<rect width="1440" height="900" fill="#122236"/>'+
    label(52,69,'躯干量体',ink,38)+label(247,66,size?'独立体型':'白羽星使   /   V26',gold,22)+
    label(1384,64,'SVG LIVE2D     /     33 圈 × 64 点',muted,18,'end')+
    '<rect x="48" y="108" width="720" height="703" rx="20" fill="#263d55"/>'+
    '<rect x="788" y="108" width="604" height="703" rx="20" fill="#1c3148"/>'+
    label(238,157,'正面   ·   宽度',ink,19,'middle')+label(582,157,'侧面   ·   厚度',ink,19,'middle')+
    view(model,238,0,rows,scale)+view(model,582,90,rows,scale)+
    label(840,161,'自然站姿的截面',ink,25)+label(1356,160,'母版坐标',gold,17,'end')+
    table(rows,size?.heights)+joints+
    label(52,858,'以身体中线为 X = 0，Y 向下，Z 朝向镜头。青色点为关节中心，棕色线为右表所列的截面。',muted,18)+
    '</svg>'
}
