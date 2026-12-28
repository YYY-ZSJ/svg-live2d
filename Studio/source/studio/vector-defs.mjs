import {nodePath,setValue,listSplice} from './change-data.mjs';
import {planEffectiveStyle} from './vector-style.mjs';

const sizes=new Set(['width','height','rx','ry','r','fr']);
const validLength=/^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?%?$/i;
export function lengthValue(name,value){
  const s=String(value);
  if(!validLength.test(s)||!Number.isFinite(parseFloat(s))||(sizes.has(name)&&parseFloat(s)<0))throw Error('需要有效的 SVG 长度 '+name);
  return s;
}
export function units(value){
  if(value!=='userSpaceOnUse'&&value!=='objectBoundingBox')throw Error('SVG 资源坐标单位无效');
  return value;
}
// Only detached authoring nodes enter this function. Apply the same cascade policy as ordinary source edits.
export function setDraftStyle(model,index,node,name,value){
  const id=node[1].id??Symbol(node[0]),local=new Map(index);local.set(id,node);
  for(const d of planEffectiveStyle(model,local,{id,name,value})){
    if(d.after===null)delete node[1][d.key];else node[1][d.key]=d.after;
  }
}
export function storeResource(model,resource,old){
  if(old)return setValue(model,nodePath(model,old[1].id),resource);
  const root=model.source.svg,j=root.findIndex((v,i)=>i>=2&&v?.[0]==='defs');
  return j<0?listSplice(model,['source','svg'],root.length,0,[['defs',{},resource]]):
    listSplice(model,['source','svg',j],root[j].length,0,[resource]);
}
