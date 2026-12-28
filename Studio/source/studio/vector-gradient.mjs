import {lengthValue,units,setDraftStyle,storeResource} from './vector-defs.mjs';
import {validNewId,copyId} from './vector-references.mjs';
import {parseTransform} from './vector-transform.mjs';
import {planEffectiveStyle} from './vector-style.mjs';

export const gradientAxes={linearGradient:['x1','y1','x2','y2'],radialGradient:['cx','cy','r','fx','fy','fr']};
export function updateStop(model,index,node,cmd){
  if(cmd.offset!==undefined){
    if(!Number.isFinite(cmd.offset)||cmd.offset<0||cmd.offset>1)throw Error('色标位置应在 0 至 1 之间');
    node[1].offset=String(cmd.offset);
  }
  for(const [field,name] of [['color','stop-color'],['opacity','stop-opacity']])if(cmd[field]!==undefined)setDraftStyle(model,index,node,name,String(cmd[field]));
}
function inherit(index,node,href){
  const a=node[1];
  if(href===null){delete a.href;delete a['xlink:href'];return;}
  if(typeof href!=='string'||!href.startsWith('#'))throw Error('渐变继承需要本地 #ID');
  const seen=new Set([a.id]);let next=href;
  while(next){
    const id=next.slice(1),g=index.get(id);
    if(!g||!Object.hasOwn(gradientAxes,g[0]))throw Error('找不到继承的渐变 '+next);
    if(seen.has(id))throw Error('渐变继承形成循环 '+id);
    seen.add(id);next=g[1].href??g[1]['xlink:href'];
  }
  if(a['xlink:href']!==undefined&&a.href===undefined)a['xlink:href']=href;else a.href=href;
}
export function planGradient(model,index,cmd){
  const old=index.get(cmd.id);
  if(!Object.hasOwn(gradientAxes,cmd.type)||old&&old[0]!==cmd.type)throw Error('渐变类型与源对象不符');
  const node=old?structuredClone(old):[cmd.type,{id:validNewId(index,cmd.id)}],a=node[1],local=new Map(index);
  local.set(cmd.id,node);
  if(cmd.units===null)delete a.gradientUnits;
  else if(cmd.units!==undefined)a.gradientUnits=units(cmd.units);
  if(cmd.spread===null)delete a.spreadMethod;
  else if(cmd.spread!==undefined){
    if(!['pad','reflect','repeat'].includes(cmd.spread))throw Error('扩展方式应为 pad、reflect 或 repeat');
    a.spreadMethod=cmd.spread;
  }
  if(cmd.transform!==undefined){
    if(cmd.transform===null)delete a.gradientTransform;
    else{parseTransform(cmd.transform);a.gradientTransform=cmd.transform;}
  }
  if(cmd.href!==undefined)inherit(local,node,cmd.href);
  for(const [k,v] of Object.entries(cmd.coords??{})){
    if(!gradientAxes[cmd.type].includes(k))throw Error('该渐变没有坐标 '+k);
    if(v===null)delete a[k];else a[k]=lengthValue(k,v);
  }
  if(cmd.stops!==undefined){
    if(!Array.isArray(cmd.stops)||node.slice(2).some(n=>n?.[0]==='stop'))throw Error('已有色标请使用 gradient-stop 逐项修改');
    for(const [i,stop] of cmd.stops.entries()){
      if(!stop||!Number.isFinite(stop.offset)||typeof stop.color!=='string')throw Error('新色标需要位置和颜色');
      const base=cmd.id+'-stop-'+(i+1),id=validNewId(local,stop.id??(local.has(base)?copyId(local,base):base));
      const n=['stop',{id}];local.set(id,n);updateStop(model,local,n,stop);node.push(n);
    }
  }
  const out=[storeResource(model,node,old)];
  if(cmd.target!==undefined){
    const name=cmd.paint??'fill';if(!['fill','stroke'].includes(name)||!index.has(cmd.target))throw Error('请选择填充或描边的源对象');
    out.push(...planEffectiveStyle(model,local,{id:cmd.target,name,value:'url(#'+cmd.id+')'}));
  }
  return out;
}
