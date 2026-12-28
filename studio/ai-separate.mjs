import {fields} from './ai-cues.mjs';
import {at,invert} from './geometry.mjs';
import {contourSpace,cutSpan} from './ai-contours.mjs';
import {pathSegments,serializeSegments} from './path-data.mjs';
import {separateSourceContour,subpaths} from './path-subpaths.mjs';
import {contourEdit} from './source-contour-edit.mjs';
import {walk} from './document-read.mjs';
import {sheetBlocks} from './vector-references.mjs';
import {declarations} from './vector-style.mjs';
import {selectorList} from './vector-runtime-css.mjs';
import {selectorMayMatch} from './vector-layout-geometry.mjs';

const controlsPath=css=>declarations(css).some(d=>d.name?.toLowerCase()==='d');
const explicitId=/\[\s*id\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\]\s]+))\s*\]/gi;

function checkSheet(css,original,copy){
  sheetBlocks(css,(raw,body)=>{
    const head=raw.replace(/\/\*[\s\S]*?\*\//g,'').trim();
    if(/^@(media|supports|layer|container|scope)\b/i.test(head))checkSheet(body,original,copy);
    if(head.startsWith('@'))return '';
    // duplicate remaps #id tokens, but literal [id="…"] selectors stay unchanged.
    const normalized=head.replace(explicitId,(_,a,b,c)=>'#'+(a??b??c));
    const selectors=selectorList(normalized);
    const matches=attrs=>selectors.some(s=>selectorMayMatch(s,'path',attrs));
    const source=matches(original),piece=matches(copy);
    if(!source&&!piece)return '';
    if(controlsPath(body)||/\[\s*d\s*[~|^$*]?=/i.test(head))
      throw Error('CSS 控制路径 d，请先将轮廓和外观写回原稿属性');
    if(piece&&!source)throw Error('CSS 单独设置了新绘片 '+copy.id+' 的样式，请换用其他 ID');
    if(source&&!piece&&normalized!==head)throw Error('CSS 按 id 属性设置原件样式，请先改用 #'+original.id+' 选择器');
    return '';
  });
}

// The editor checks rendered instances and computed d. Check declared overrides
// here too, before an AI batch can save an unrendered edit.
function checkSource(svg,node,newId){
  const attrs=node[1],copy={...attrs,id:newId};
  if(controlsPath(attrs.style??''))throw Error('行内 CSS 控制路径 d，请先将轮廓写回原稿属性');
  if(node.slice(2).some(n=>Array.isArray(n)&&n[1].attributeName==='d'))
    throw Error('原轮廓含路径动画，请先确认静止画稿');
  walk(svg,n=>{
    const [tag,a]=n,ref=(a.href??a['xlink:href'])?.trim();
    if(tag!=='a'&&(ref==='#'+attrs.id||ref==='#'+newId))
      throw Error('拆片会改变 SVG 引用 '+(a.id??tag)+' → '+ref+'，请改为引用父组或换用其他 ID');
    if(tag==='style')checkSheet(n.slice(2).join(''),attrs,copy);
  });
}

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
      checkSource(model.source.svg,node,newId);
      const {selected,remaining}=split(node[1].d,row,model,index);
      const {commands,reason,skin,link}=contourEdit(model,id,newId,selected,remaining);
      if(reason)throw Error(reason);
      for(const command of commands)emit(command,at);
      pieces.push({id,newId,...skin&&{inheritedSkin:skin.id},...link&&{sharedMesh:link.source}});
    }catch(error){error.at=at;throw error;}
  }
  return {count:pieces.length,first:pieces.slice(0,4)};
}
