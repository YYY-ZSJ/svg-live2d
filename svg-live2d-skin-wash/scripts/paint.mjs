import {readFileSync,writeFileSync} from 'node:fs'
import {parseArgs} from 'node:util'
import {field} from './field.mjs'
import {layers,validPaint} from './layers.mjs'

function check(ok,msg){if(!ok)throw new Error(msg)}
function validName(s){return typeof s==='string'&&/^[\p{L}_][\p{L}\p{N}_.-]*$/u.test(s)}
function clipping(id,ref){
  return '<defs><clipPath id="'+id+'" clipPathUnits="userSpaceOnUse"><use href="#'+ref+'" clip-rule="evenodd"/></clipPath></defs>'
}

export function paint(svg,map){
  check(/<svg\b/.test(svg)&&/<\/svg>/.test(svg),'缺少 SVG 根节点')
  check(Array.isArray(map.regions)&&map.regions.length,'缺少 regions')
  const ids=new Map()
  const tags=svg.replace(/<!--[\s\S]*?-->/g,'').match(/<[\w:-]+\s[^<>]*>/g)??[]
  for(const tag of tags){
    const key=tag.match(/\sid\s*=\s*["']([^"']+)["']/)?.[1]
    if(!key)continue
    check(!ids.has(key),'原图 ID 重复 · '+key)
    ids.set(key,tag)
  }
  for(const cfg of map.regions){
    const {id,clip,allow,material='joint',color,gain=1}=cfg
    check(validName(id),'非法区域 ID')
    validPaint(cfg)
    check(allow===undefined||allow!==clip,'指段白名单必须独立于整只手的外轮廓')
    for(const key of [clip,...(allow===undefined?[]:[allow])]){
      const tag=ids.get(key)
      check(validName(key)&&/^<path\s/.test(tag??''),'未找到裁剪 path · '+key)
      check(!/\s(?:transform|style|class|clip-path|mask)\s*=/.test(tag),'请用同坐标系、无变换的简单裁剪路径 · '+key)
    }
    const marker='<!--wash:'+id+'-->',prefix='wash-'+id
    check(svg.split(marker).length===2,'插入标记必须恰好有一个 · '+marker)
    check(![...ids.keys()].some(s=>s===prefix||s.startsWith(prefix+'-')),'图层 ID 冲突 · '+prefix)
    let body=layers(field(cfg),prefix,material,color,gain)
    for(const [suffix,key] of [['allowed',allow],['skin',clip]]){
      if(!key)continue
      const name=prefix+'-'+suffix
      body=clipping(name,key)+'<g clip-path="url(#'+name+')">'+body+'</g>'
    }
    svg=svg.replace(marker,()=>body)
    ids.set(prefix,'')
  }
  return svg
}

if(import.meta.main){
  const {values:{svg,map,out}}=parseArgs({options:{svg:{type:'string'},map:{type:'string'},out:{type:'string'}}})
  check(svg&&map&&out,'用法 node paint.mjs --svg 输入.svg --map 标记.json --out 新稿.svg')
  const result=paint(readFileSync(svg,'utf8'),JSON.parse(readFileSync(map,'utf8').replace(/^\uFEFF/,'')))
  writeFileSync(out,result,{flag:'wx'})
  console.log('已写出 '+out)
}
