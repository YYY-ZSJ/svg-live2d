import {fields} from './ai-cues.mjs';
import {pointBox,pointBoxes,matchingBoxes} from './ai-point-regions.mjs';
import {walk} from './document-read.mjs';
import {at,invert} from './geometry.mjs';
import {pathSegments,pointList,pointsOf,serializeSegments} from './path-data.mjs';
import {outlineTopology} from './outline-forms.mjs';
import {outlineKey} from './outline-edit.mjs';
import {layoutGeometry} from './vector-layout-geometry.mjs';

// Only a new binding on the same source path can use a queried point address.
export function initialOutline(op,revision,base,current,where){
  const {value}=op;
  if(!value||typeof value.target!=='string'||Object.hasOwn(value,'topology'))return op;
  try{
    if(revision===undefined)throw Error('首次省略 topology 时须带上 find 返回的 revision');
    const active=current(),{target,id}=value;
    if([base,active].some(s=>s.model.rig.outlines?.some(f=>f.id===id)))
      throw Error(id+' 已有绑定，整条替换须保留 topology，改一格用 outline.key');
    const path=active.index.get(target),before=base.index.get(target);
    if(path?.[0]!=='path')throw Error('请指定存在的 path 图层 '+target);
    if(before?.[0]!=='path'||before[1].d!==path[1].d)
      throw Error(target+' 在同一批中新建或已改稿，请用 find 复查后另建绑定');
    return {...op,value:{...value,topology:outlineTopology(pathSegments(path[1].d))}};
  }catch(error){error.at??=where+'.value.topology';throw error;}
}

export function planPointAxes({paint=[],revision},pendingModel,emit){
  for(const [i,row] of paint.entries()){
    const spec=row?.points,where='paint['+i+'].points';
    if(spec?.indices!==undefined&&revision===undefined)
      throw Object.assign(Error('按点号编辑请带上 find 返回的 revision'),{at:where+'.indices'});
    const key=spec?.key;
    if(key===undefined)continue;
    try{
      const {create,parameter:id}=fields(key,['parameter','at','create'],where+'.key');
      if(typeof id!=='string'||!id.trim())throw Error(where+'.key 需要 parameter');
      if(create===undefined||create===false)continue;
      const range=create===true?[0,1]:create;
      if(!Array.isArray(range)||range.length!==2||!range.every(Number.isFinite)||
          range[0]>0||range[1]<0||range[0]>=range[1])
        throw Error('create 用布尔值或包含 0 的递增范围 [min,max]');
      if(Object.hasOwn(pendingModel().rig.parameters,id))throw Error('参数 '+id+' 已存在，请去掉 key.create');
      emit({op:'param.set',id,value:{min:range[0],max:range[1],default:0}},where+'.key');
    }catch(error){error.at??=where+'.key';throw error;}
  }
}

function validMove(v,key){
  return Array.isArray(v)&&v.length===2&&v.every(Number.isFinite)&&(key!==undefined||v.some(n=>n!==0));
}

function indexMoves(indices,by,key,where){
  if(!Array.isArray(indices)||!indices.length)throw Error(where+'.indices 需要非空点号列表');
  const seen=new Set();
  for(const [j,i] of indices.entries()){
    if(!Number.isSafeInteger(i)||i<0||seen.has(i))
      throw Object.assign(Error('点号须为不重复的非负整数'),{at:where+'.indices['+j+']'});
    seen.add(i);
  }
  const shared=Array.isArray(by)&&by.length===2&&by.every(Number.isFinite);
  const moves=shared?[by]:by;
  if(!Array.isArray(moves)||!shared&&moves.length!==indices.length)
    throw Error(where+'.by 请给出一个位移 [dx,dy] 或与点号等长的位移列表');
  for(const [j,v] of moves.entries())if(!validMove(v,key))
    throw Object.assign(Error('需要原画位移 [dx,dy]，静态改形不能为零'),{at:where+'.by['+j+']'});
  return moves;
}

function options(input,ids,where){
  const {region,regions,kind,by,counts,key,indices}=fields(input,['region','regions','kind','by','counts','key','indices'],where);
  if(new Set(ids).size!==ids.length)throw Error(where+' 图层重复');
  if(region!==undefined&&regions!==undefined)throw Error(where+' 请只选 region 或 regions');
  if(kind!==undefined&&!['point','handle'].includes(kind))throw Error(where+'.kind 需要 point 或 handle');
  if(indices!==undefined){
    if(region!==undefined||regions!==undefined||counts!==undefined)
      throw Error(where+'.indices 不能与 region、regions 或 counts 混用');
    return {indices,kind,moves:indexMoves(indices,by,key,where),key};
  }
  const single=regions===undefined;
  const boxes=single?[pointBox(region)]:pointBoxes(regions),moves=single?[by]:by;
  if(!Array.isArray(moves)||moves.length!==boxes.length||moves.some(v=>!validMove(v,key)))
    throw Error(where+'.by 每框需要原画位移 [dx,dy]，静态改形不能为零');
  if(!Array.isArray(counts)||counts.length!==ids.length)throw Error(where+'.counts 须与图层名单一致');
  const expected=single?counts.map(n=>[n]):counts;
  if(expected.some(row=>!Array.isArray(row)||row.length!==boxes.length||row.some(n=>!Number.isSafeInteger(n)||n<1)))
    throw Error(where+'.counts 按名单填写各层正整数命中数，多框每层一行');
  return {boxes,kind,moves,expected,key};
}

function movePoint(p,matrix,x,y,move,offset){
  const [u,v]=move,[dx,dy]=offset;
  const next=[p[0]+dx,p[1]+dy],[nx,ny]=at(matrix,next);
  if(!Number.isFinite(nx)||!Number.isFinite(ny)||
      u!==0&&(x+u===x||nx===x)||v!==0&&(y+v===y||ny===y))
    throw Error('位移超出可表示范围');
  return next;
}

function selectIndices(segments,{indices,kind,moves},move,where,previous){
  const points=pointList(segments);
  for(const [j,index] of indices.entries()){
    const point=points[index];
    if(!point||kind&&kind!==point.kind){
      const why=point?' 类型为 '+point.kind+'，需要 '+kind:' 不存在，共 '+points.length+' 点';
      throw Object.assign(Error('点号 '+index+why+'，请用 find 复查'),{at:where+'.indices['+j+']'});
    }
    if(previous&&(previous[index]?.segment!==point.segment||previous[index].role!==point.role))
      throw Object.assign(Error('同批编辑改变了点号 '+index+' 的段号或角色。请分步修改并用 find 复查'),{at:where+'.indices['+j+']'});
    move(point.segment,point.role,moves.length===1?0:j);
  }
}

function selectRegions(segments,matrix,{boxes,kind},expected,move){
  const hits=boxes.map(()=>0);
  for(const [i,s] of segments.entries()){
    if(s.type==='Z')continue;
    for(const role of ['c1','c2','q','end']){
      const p=s[role];
      if(!p||kind&&kind!==(role==='end'?'point':'handle'))continue;
      const world=at(matrix,p),[j,next]=matchingBoxes(boxes,...world);
      if(next!==undefined)throw Error('第 '+i+' 段 '+role+' 同时落入 regions['+j+'] 和 regions['+next+']');
      if(j!==undefined){
        move(i,role,j,world);
        hits[j]++;
      }
    }
  }
  for(const [j,n] of hits.entries())if(n!==expected[j])
    throw Error((hits.length>1?'regions['+j+'] ':'')+'命中 '+n+' 个点，与 counts 的 '+expected[j]+' 不符，请用 find 复查');
}

export function localOffset([a,b,c,d],[u,v]){
  return [a*u+c*v,b*u+d*v];
}

function shift(path,matrix,spec,layer,where,original){
  const {moves,key,indices}=spec,inverse=invert(matrix);
  const offsets=moves.map(move=>localOffset(inverse,move));
  const segments=pathSegments(path),edits=[];
  function move(i,role,j,world){
    const p=segments[i][role],[x,y]=world??at(matrix,p);
    segments[i][role]=movePoint(p,matrix,x,y,moves[j],offsets[j]);
    if(key)edits.push({ref:[i,role],by:offsets[j]});
  }
  if(indices){
    const previous=original!==undefined&&original!==path?pointsOf(original):undefined;
    selectIndices(segments,spec,move,where,previous);
  }else selectRegions(segments,matrix,spec,spec.expected[layer],move);
  if(key)return {segments,edits};
  // 框外的 S/T 反射柄保持原位，必要时写成显式 C/Q。
  return serializeSegments(segments,true);
}

function sharedTargets(svg){
  const targets=new Set();
  walk(svg,([tag,attrs])=>{
    if(!['use','textPath','mpath'].includes(tag))return;
    const ref=(attrs.href??attrs['xlink:href'])?.trim();
    if(!ref?.startsWith('#'))return;
    const id=ref.slice(1);
    targets.add(id);
    try{targets.add(decodeURIComponent(id));}catch{/* 原图 ID 可含百分号。 */}
  });
  return targets;
}

export function editablePaths(model,index,ids){
  const {entries}=layoutGeometry(model,index,{ids}),shared=sharedTargets(model.source.svg);
  return id=>{
    if(index.get(id)?.[0]!=='path')throw Error('请指定存在的 path 图层');
    const item=entries.get(id);
    if(!item?.matrix||item.error)throw Error(item?.error??'隐藏对象、定义或父级不可测');
    for(let layer=item;layer;layer=layer.ancestor)
      if(shared.has(layer.id))throw Error('图元或祖先被复用，会影响其他实例');
    return item;
  };
}

export function planPathPoints({model,index},ids,input,emit,where,original=index){
  let spec;
  try{spec=options(input,ids,where+'.points');}
  catch(error){error.at??=where+'.points';throw error;}
  const getPath=editablePaths(model,index,ids);
  for(const [i,id] of ids.entries()){
    const location=where+'.'+id+'.points';
    try{
      const item=getPath(id);
      const value=shift(item.node[1].d??'',item.matrix,spec,i,location,original.get(id)?.[1].d);
      const command=spec.key?outlineKey(model.rig,id,value.segments,value.edits,spec.key):{op:'attr',id,name:'d',value};
      emit(command,location);
    }catch(error){error.at??=location;throw error;}
  }
}
