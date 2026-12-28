import {fields} from './ai-cues.mjs';
import {pointBox,pointBoxes,coversPoint,countRegions} from './ai-point-regions.mjs';
import {indexTree,checkedPose} from './document-read.mjs';
import {bindOutline} from './outline-forms.mjs';
import {outlineOptions,outlineSelection} from './ai-outline-query.mjs';
import {at} from './geometry.mjs';
import {pointsOf,pathSegments} from './path-data.mjs';
import {layoutGeometry} from './vector-layout-geometry.mjs';

const defaultCount=8,maxCount=24;

// 端点和控制点共用一份原画度量。纯本地查询仍可检查隐藏或受 CSS 控制的路径。
export function pathDetails(model,items,{svg,error,read},scene){
  const index=indexTree(model.source.svg);
  if(svg&&!scene)scene=layoutGeometry(model,index,{ids:items.map(r=>r.id)});
  for(const row of items){
    if(row.tag!=='path'){row[error]='请指定 path 图层';continue;}
    const item=svg?scene.entries.get(row.id):null;
    if(svg&&(!item?.matrix||item.error)){row[error]=item?.error??'隐藏对象、定义或父级不可测';continue;}
    try{Object.assign(row,read(index.get(row.id)[1].d??'',item?.matrix,row.id));}
    catch(e){row[error]=e.message;}
  }
  return scene;
}

function pointOptions(rig,option){
  if(option?.kind!==undefined&&!['point','handle'].includes(option.kind))throw Error('points.kind 需要 point 或 handle');
  if(option?.regions!==undefined){
    const {regions,kind}=fields(option,['regions','kind'],'points');
    return {boxes:pointBoxes(regions),kind};
  }
  const {indices,region,kind,pose,outlines,space='both',cursor=0,limit=defaultCount}=option===true?{}:
    fields(option,['indices','region','kind','space','cursor','limit','pose','outlines'],'points');
  if(!['local','svg','both'].includes(space))throw Error('points.space 需要 local、svg 或 both');
  if(!Number.isSafeInteger(cursor)||cursor<0||!Number.isInteger(limit)||limit<1||limit>maxCount)
    throw Error('points.cursor 从 0 开始，points.limit 为 1 至 '+maxCount+' 的整数');
  if(indices!==undefined){
    if(region!==undefined)throw Error('points.region 和 points.indices 请只选一个');
    if(!Array.isArray(indices)||!indices.length||indices.length>maxCount||new Set(indices).size!==indices.length||
      indices.some(i=>!Number.isSafeInteger(i)||i<0))throw Error('points.indices 需要 1 至 '+maxCount+' 个不重复的非负整数');
  }
  if(pose!==undefined&&(!pose||typeof pose!=='object'||Array.isArray(pose)))throw Error('points.pose 需要参数值表');
  return {indices,pose,region:region===undefined?null:pointBox(region),kind,space,cursor,limit,outlines:outlineOptions(rig,outlines)};
}

function pointPage(d,m,{indices,region,kind,space,cursor,limit},posed,bindings){
  const source=pointsOf(d),points=[],missing=[];
  let count=0,sourceCount=0;
  function visit(i){
    const p=source[i];
    if(!p){missing.push(i);return;}
    if(kind&&kind!==p.kind)return;
    const local=posed?.[p.segment][p.role]??[p.x,p.y],world=m?at(m,local):null;
    if(!local.every(Number.isFinite)||world&&!world.every(Number.isFinite))throw Error('控制点超出可表示范围');
    if(region){
      const [u,v]=posed?at(m,[p.x,p.y]):world;
      if(!coversPoint(region,u,v))return;
    }
    sourceCount++;
    const onPage=count>=cursor&&points.length<limit;
    if(bindings&&!bindings.select(p,i,onPage))return;
    count++;
    if(!onPage)return;
    const row=[i,p.segment,p.role];
    if(space!=='svg')row.push(...local);
    if(space!=='local')row.push(...world.map(n=>+n.toFixed(6)));
    points.push(row);
  }
  if(indices)indices.forEach(visit);
  else for(let i=0;i<source.length;i++)visit(i);
  return {points,pointCount:count,...sourceCount!==count&&{sourceCount},...bindings?.page(),
    ...cursor+limit<count&&{nextPoint:cursor+limit},
    ...missing.length&&{missingPoints:missing}};
}

export function describePoints(model,items,option,scene){
  const spec=pointOptions(model.rig,option);
  const pose=spec.pose&&{...model.pose,...checkedPose(model.rig,spec.pose)};
  function read(d,m,id){
    if(spec.boxes)return countRegions(pointsOf(d),m,spec);
    const forms=pose||spec.outlines?model.rig.outlines?.filter(f=>f.target===id)??[]:[];
    const posed=pose&&forms.length?pathSegments(bindOutline(d,forms)(pose)):null;
    return pointPage(d,m,spec,posed,spec.outlines&&outlineSelection(forms,spec.outlines));
  }
  return pathDetails(model,items,{svg:spec.space!=='local'||Boolean(spec.region),error:'pointError',read},scene);
}
