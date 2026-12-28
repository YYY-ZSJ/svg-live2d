import {fields} from './ai-cues.mjs';
import {at,invert} from './geometry.mjs';
import {contourSpace,cutSpan} from './ai-contours.mjs';
import {pathSegments,serializeSegments} from './path-data.mjs';
import {separateSourceContour,subpaths} from './path-subpaths.mjs';
import {contourEdit} from './source-contour-edit.mjs';

function bridge(from,end,handles,inverse){
  if(handles==='line')return {type:'L',command:'L',from,end};
  if(!Array.isArray(handles)||handles.length!==4||!handles.every(Number.isFinite))
    throw Error('join 和 back 用 [x1,y1,x2,y2] 或 "line"');
  const point=p=>inverse?at(inverse,p):p;
  return {type:'C',command:'C',from,end,c1:point(handles.slice(0,2)),c2:point(handles.slice(2))};
}

function cutRange(d,{id,segments,join,back,space='local'},model,index){
  if(!['local','svg'].includes(space))throw Error('space 需要 local 或 svg');
  const {all,first,last,start,end}=cutSpan(d,segments);
  const inverse=space==='svg'?invert(contourSpace(model,index,id)):undefined;
  const forward=bridge(start,end,join,inverse);
  const reverse=back===undefined?(join==='line'?join:[...join.slice(2),...join.slice(0,2)]):back;
  const piece=[{type:'M',command:'M',end:start},...all.slice(first,last+1),
    bridge(end,start,reverse,inverse),{type:'Z',command:'Z',end:start}];
  all.splice(first,last-first+1,forward);
  // S and T shorthand must keep the original reflected control after a cut.
  return {selected:serializeSegments(piece,true),remaining:serializeSegments(all,true)};
}

function split(d,row,model,index){
  if(row.contour===undefined)return cutRange(d,row,model,index);
  if(row.segments!==undefined||row.join!==undefined||row.back!==undefined||row.space!==undefined)
    throw Error('整条 contour 与局部 segments、join、back 分开使用');
  const parts=separateSourceContour(d,row.contour);
  if(parts.count!==subpaths(pathSegments(d)).length)
    throw Error('含 Z 后未写 M 的连续轮廓，请先显式标出起点');
  return parts;
}

export function planSeparation(base,rows,current,emit,revision){
  if(revision===undefined)throw Error('拆片请带上 find 返回的 revision');
  if(!Array.isArray(rows)||!rows.length)throw Error('separate 需要非空拆片列表');
  const pieces=[];
  for(const [i,row] of rows.entries()){
    const at='separate['+i+']';
    try{
      const {id,newId}=fields(row,['id','newId','contour','segments','join','back','space'],at);
      const {model,index}=current(),node=index.get(id);
      if(node?.[0]!=='path'||!node[1].d)throw Error('请指定已有 path 的 id');
      if(typeof newId!=='string'||!newId.trim()||index.has(newId))throw Error('请用未占用的 newId');
      if(node[1].d!==base.index.get(id)?.[1]?.d)throw Error('原轮廓已变化，请重查段号后拆片');
      const {selected,remaining}=split(node[1].d,row,model,index);
      const {commands,reason,skin,link}=contourEdit(model,id,newId,selected,remaining);
      if(reason)throw Error(reason);
      for(const command of commands)emit(command,at);
      pieces.push({id,newId,...skin&&{inheritedSkin:skin.id},...link&&{sharedMesh:link.source}});
    }catch(error){error.at=at;throw error;}
  }
  return {count:pieces.length,first:pieces.slice(0,4)};
}
