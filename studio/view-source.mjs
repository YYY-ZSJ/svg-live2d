import {copiedTree} from './vector-references.mjs';
import {passiveSvgIssue,svgSupport} from './svg-support.mjs';
import {validateView} from './project-settings.mjs';
import {digestText} from './resource-digest.mjs';

const allowed=new Set('svg g defs path rect circle ellipse line polyline polygon use linearGradient radialGradient stop pattern clipPath mask title desc'.split(' '));
export const viewDigest=ref=>digestText(JSON.stringify([ref.view,ref.svg]));
export function copyViewSource(index,reference,newId,expected) {
  if(reference?.svg?.[0]!=='svg'||!reference.svg[1]?.id||!reference.name?.trim()||!/^[0-9a-f]{64}$/i.test(reference.sha256??''))throw Error('请选择导入后带原文件指纹的 SVG 补片');
  validateView(reference.view);
  if(reference.processingInstructions?.length)throw Error('请先把参考图的外部样式转换为绘图对象上的样式');
  const ids=new Set();
  function check(n) {
    if(typeof n==='string')return;
    if(!Array.isArray(n)||!allowed.has(n[0])||!n[1]||typeof n[1]!=='object'||Array.isArray(n[1]))throw Error('补片需为静态、自包含的矢量图；样式表请转为对象样式');
    const attrs=n[1];
    if(Object.values(attrs).some(v=>typeof v!=='string')||passiveSvgIssue(n[0],attrs))throw Error('补片含有非静态的矢量属性');
    if(attrs.id){if(ids.has(attrs.id))throw Error('参考图 ID 重复 '+attrs.id);ids.add(attrs.id);}
    if(attrs.class||attrs.style&&/@|var\(/i.test(attrs.style))throw Error('请先把参考图的 class、CSS 变量或条件外观转换为对象样式');
    for(const child of n.slice(2))check(child);
  }
  check(reference.svg);
  const issues=svgSupport({source:reference}).issues.filter(i=>i.behavior==='unresolved'||i.behavior==='rejected');
  if(issues.length)throw Error('参考图的外部或悬空引用需先内联 '+(issues[0].uri??issues[0].path));
  const hash=viewDigest(reference);
  if(expected!==undefined&&expected!==hash)throw Error('参考图指纹与预览不符');
  const {result,map}=copiedTree(index,reference.svg,newId);
  // Keep the donor viewport and its original clipping. Its output coordinates now equal its input units.
  const [x,y,w,h]=reference.view;
  Object.assign(result[1],{x:String(x),y:String(y),width:String(w),height:String(h),viewBox:reference.view.join(' ')});
  return {node:result,objects:Object.fromEntries(map),hash};
}
