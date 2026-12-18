import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import expected from './V26.json' with {type:'json'}
import {frontLayers} from './layers.mjs'
import {digest,skill} from './options.mjs'
import {assembly} from '../assets/基准/制作/衣装/scene.mjs'
import {plot,svgFile,extent} from '../assets/基准/制作/衣装/vector.mjs'
import {fabrics,garmentObj,mtlName} from '../assets/基准/制作/衣装/export.mjs'

// 此处只比较未改型的白羽站姿。校验值来自 V26 已交付的文件，与本次输出独立。
export function baseline(){
  const source={躯干:'form',全身试穿:'fit',整套衣装:'outfit',连身上衣:'suit',
    背部披肩:'shawl',双袖:'wrap',腰带:'belt',裙与披帛:'skirt'}
  const render=plot(3)
  const match=(name,data)=>assert.equal(digest(data),expected[name],'V26 基准不符 · '+name)
  match('sections.json',readFileSync(join(skill,'assets/基准/制作/衣装/sections.json')))
  match(mtlName,fabrics())
  for(const [name,key] of Object.entries(source)){
    const {parts}=assembly({},key)
    match('白羽星使_'+name+'.obj',garmentObj(parts))
    match('白羽星使_'+name+'.svg',svgFile(render(parts),extent(parts,.8)))
  }
  const {paths}=frontLayers()
  match('上衣路径',paths)
  const count=Object.keys(source).length
  return {原版SVG:count,原版OBJ:count,材质库:1,原截面:1,上衣分层路径:paths.split('\n').length}
}
