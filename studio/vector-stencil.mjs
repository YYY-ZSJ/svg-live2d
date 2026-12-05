import {lengthValue,units,setDraftStyle,storeResource} from './vector-defs.mjs';
import {pointsOf} from './path-data.mjs';
import {planEffectiveStyle} from './vector-style.mjs';
import {validNewId} from './vector-references.mjs';

export const stencilGeometry={path:['d'],rect:['x','y','width','height','rx','ry'],circle:['cx','cy','r'],ellipse:['cx','cy','rx','ry']};
const kinds={clipPath:'clip-path',mask:'mask'};
function reaches(root,wanted,index,seen=new Set()){
  if(!Array.isArray(root)||seen.has(root))return false;
  if(root[1].id===wanted)return true;
  seen.add(root);
  const attr=root[1],refs=[attr.href??attr['xlink:href']].filter(x=>x?.startsWith('#')).map(x=>x.slice(1));
  for(const value of Object.values(attr))for(const m of String(value).matchAll(/url\(\s*['"]?#([^'")\s]+)['"]?\s*\)/gi))refs.push(m[1]);
  return refs.some(id=>reaches(index.get(id),wanted,index,seen))||root.slice(2).some(n=>reaches(n,wanted,index,seen));
}
function application(model,index,effect,target){
  if(!index.has(target))throw Error('找不到应用目标 '+target);
  if(reaches(effect,target,index))throw Error('资源引用会形成循环 '+target);
  return planEffectiveStyle(model,index,{id:target,name:kinds[effect[0]],value:'url(#'+effect[1].id+')'});
}
function updateShape(model,index,resource,s){
  if(!s||!Object.hasOwn(stencilGeometry,s.tag))throw Error('蒙版或剪裁形状需为路径、矩形、圆或椭圆');
  let n=resource.slice(2).find(v=>v?.[1]?.id===s.id);
  if(!n){n=[s.tag,{id:validNewId(index,s.id)}];resource.push(n);}
  if(n[0]!==s.tag)throw Error('已有形状类型不同，请新建另一形状或编辑已有类型');
  index.set(s.id,n);
  for(const [key,value] of Object.entries(s.attrs??{})){
    if(!stencilGeometry[s.tag].includes(key))throw Error('该形状没有几何属性 '+key);
    if(key==='d'){pointsOf(value);n[1].d=value;}else n[1][key]=lengthValue(key,value);
  }
  if(s.rule!==undefined)setDraftStyle(model,index,n,resource[0]==='mask'?'fill-rule':'clip-rule',s.rule);
  if(resource[0]==='mask'){
    if(s.fill!==undefined)setDraftStyle(model,index,n,'fill',s.fill);
    if(s.opacity!==undefined)setDraftStyle(model,index,n,'opacity',String(s.opacity));
  }else if(s.fill!==undefined||s.opacity!==undefined)throw Error('剪裁按形状覆盖，半透明或颜色请使用蒙版');
}
function updateResource(model,index,resource,cmd){
  const mask=resource[0]==='mask',a=resource[1];
  if(cmd.units!==undefined)a[mask?'maskContentUnits':'clipPathUnits']=units(cmd.units);
  if(!mask&&(cmd.maskType!==undefined||cmd.region!==undefined))throw Error('只有蒙版使用模式和可见区域');
  if(cmd.maskType!==undefined)setDraftStyle(model,index,resource,'mask-type',cmd.maskType);
  for(const [key,value] of Object.entries(cmd.region??{})){
    if(key==='units')a.maskUnits=units(value);
    else if(['x','y','width','height'].includes(key))a[key]=lengthValue(key,value);
    else throw Error('未知蒙版区域属性 '+key);
  }
  if(cmd.clip!==undefined){
    if(cmd.clip!==null){
      const parent=index.get(cmd.clip);
      if(parent?.[0]!=='clipPath')throw Error('嵌套剪裁需引用已存在的 clipPath');
      if(reaches(parent,cmd.id,index))throw Error('嵌套剪裁会形成循环 '+cmd.id);
    }
    setDraftStyle(model,index,resource,'clip-path',cmd.clip===null?'none':'url(#'+cmd.clip+')');
  }
  if(cmd.shape!==undefined)updateShape(model,index,resource,cmd.shape);
}
export function planStencil(model,index,cmd){
  const old=index.get(cmd.id);
  if(cmd.op==='stencil.apply'){
    if(!old||!Object.hasOwn(kinds,old[0]))throw Error('请选择已存在的 clipPath 或 mask');
    return application(model,index,old,cmd.target);
  }
  if(!Object.hasOwn(kinds,cmd.kind)||old&&old[0]!==cmd.kind)throw Error('剪裁或蒙版类型与资源 ID 不符');
  const resource=old?structuredClone(old):[cmd.kind,{id:validNewId(index,cmd.id)}];
  const local=new Map(index);local.set(cmd.id,resource);
  updateResource(model,local,resource,cmd);
  const after=cmd.target!==undefined?application(model,local,resource,cmd.target):[];
  return [storeResource(model,resource,old),...after];
}
