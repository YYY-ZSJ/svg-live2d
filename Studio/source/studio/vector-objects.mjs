import {nodePath,setValue,listSplice} from './change-data.mjs';
import {copyId,copiedTree,externalCopyStyles,validNewId,assertCanRemove} from './vector-references.mjs';
import {parseTransform,changedParentTransform} from './vector-transform.mjs';
import {pointsOf} from './path-data.mjs';

export const shapeTags=['path','rect','circle','ellipse','line','polygon','polyline','use','image','text','tspan','g','defs','linearGradient','radialGradient','pattern','clipPath','mask','stop','style'];
const containers=new Set(['svg','g','defs','pattern','clipPath','mask','symbol','a','switch','marker']);
const gradients=new Set(['linearGradient','radialGradient']);
const samePath=(a,b)=>a.length===b.length && a.every((k,i)=>k===b[i]);
const prefix=(a,b)=>a.length<=b.length && a.every((k,i)=>k===b[i]);
const at=(model,path)=>path.reduce((node,k)=>node[k],model);
function element(index,id) {
  const n=index.get(id);if(!n)throw Error('找不到 SVG 对象 '+id);return n;
}
function parentAllows(parent,tag) {
  if(tag==='tspan'&&['text','tspan'].includes(parent[0]))return;
  if(!(gradients.has(parent[0])?tag==='stop':containers.has(parent[0]) && tag!=='stop' && tag!=='tspan'))throw Error('此节点不能包含 '+tag);
}
function position(parent,before,except) {
  if(before===undefined || before===null)return parent.length;
  const i=parent.findIndex((node,k)=>k>=2 && node?.[1]?.id===before);
  if(i<2 || parent[i]===except) throw Error('同级插入位置无效 '+before);
  return i;
}
function parentPathFor(model,id) {
  return id===undefined || id===null?['source','svg']:nodePath(model,id);
}
function assertAttr(name,value,index) {
  if(typeof name!=='string' || !/^[a-zA-Z_][\w:.-]*$/.test(name) ||
      /^on/i.test(name) || ['id','xmlns','xmlns:xlink','__proto__','constructor','prototype'].includes(name))throw Error('属性名称不可编辑 '+name);
  if(value===null)return;
  if(typeof value!=='string' || value.includes('\u0000'))throw Error('属性必须是 SVG 文本');
  if(name==='d')pointsOf(value);
  if(name==='transform' || name==='gradientTransform' || name==='patternTransform')parseTransform(value);
  if(name==='href' || name==='xlink:href') {
    if(!value.startsWith('#') || !index.has(value.slice(1)))throw Error('只支持当前 SVG 内已存在的引用');
  }
  for(const m of value.matchAll(/url\s*\(\s*["']?([^)'"\s]+)["']?\s*\)/gi)) {
    if(!m[1].startsWith('#') || !index.has(m[1].slice(1)))throw Error('找不到本地资源 '+m[1]);
  }
}
function makeNode(index,cmd) {
  const {tag,id}=cmd;
  if(!shapeTags.includes(tag))throw Error('不可创建的 SVG 元素 '+tag);
  const attrs={id:validNewId(index,id)};
  if(cmd.attrs!==undefined && (!cmd.attrs || Array.isArray(cmd.attrs) || typeof cmd.attrs!=='object'))throw Error('对象属性无效');
  for(const [name,value] of Object.entries(cmd.attrs??{})) {
    assertAttr(name,value,index);if(value!==null)attrs[name]=value;
  }
  const node=[tag,attrs];
  if(cmd.text!==undefined) {
    if(!['text','tspan','style'].includes(tag) || typeof cmd.text!=='string')throw Error('节点不能接收文本');
    if(tag==='style')checkSheet(cmd.text);
    node.push(cmd.text);
  }
  return node;
}
function checkSheet(text) {
  if(typeof text!=='string' || /@import\b|<\s*\/\s*style\b/i.test(text))throw Error('仅支持项目内的 SVG 样式表');
  for(const url of text.matchAll(/url\s*\(\s*(["']?)(.*?)\1\s*\)/gi))if(!url[2].trim().startsWith('#'))throw Error('样式表只能引用当前 SVG 内的资源');
}
function location(model,id) {
  const path=nodePath(model,id);
  if(path.length===2)throw Error('根 SVG 不能移动或删除');
  const parentPath=path.slice(0,-1);
  return {path,parentPath,i:path.at(-1),parent:at(model,parentPath)};
}
function moveObject(model,index,cmd) {
  const src=location(model,cmd.id), n=element(index,cmd.id);
  const dest=cmd.op==='reorder'?src.parentPath:parentPathFor(model,cmd.parent);
  const parent=at(model,dest);
  if(prefix(src.path,dest))throw Error('不能将对象移入其后代');
  parentAllows(parent,n[0]);
  const p=position(parent,cmd.before,n);
  const same=samePath(src.parentPath,dest);
  if(same && (p===src.i || p===src.i+1))return [];
  let moved=n;
  if(!same && !cmd.keepLocal) {
    moved=structuredClone(n);moved[1].transform=changedParentTransform(model,src.path,dest);
  }
  const remove=listSplice(model,src.parentPath,src.i,1);
  const insert=listSplice(model,dest,p,0,[moved]);
  if(same && p>src.i)insert.index--;
  if(!same && prefix(src.parentPath,dest) && dest[src.parentPath.length]>src.i)insert.path[src.parentPath.length]--;
  return [remove,insert];
}
function groupObjects(model,index,cmd) {
  const ids=cmd.members;
  if(!Array.isArray(ids) || !ids.length || new Set(ids).size!==ids.length)throw Error('分组需指定不同的同级对象');
  const first=location(model,ids[0]),positions=ids.map(id=>{
    const loc=location(model,id);
    if(!samePath(first.parentPath,loc.parentPath))throw Error('请先移动到同一父层');
    return loc.i;
  }).sort((a,b)=>a-b);
  parentAllows(first.parent,'g');
  if(cmd.splitRuns!==undefined&&typeof cmd.splitRuns!=='boolean')throw Error('分段分组需要布尔值');
  const runs=[];
  for(const position of positions){
    const last=runs.at(-1),gap=last&&first.parent.slice(last.end+1,position);
    if(!last||gap.some(n=>Array.isArray(n)||!/^[\t\n\r ]*$/.test(n)))runs.push({start:position,end:position});
    else last.end=position;
  }
  if(runs.length>1&&!cmd.splitRuns)throw Error('请选择绘制顺序连续的对象，或先调整顺序');
  const edits=runs.map(({start,end},i)=>{
    const id=validNewId(index,i?cmd.id+'-'+(i+1):cmd.id);
    const span=first.parent.slice(start,end+1);
    return listSplice(model,first.parentPath,start,span.length,[['g',{id},...span]]);
  });
  return edits.reverse(); // Later sibling ranges must be replaced before earlier indices can change.
}

function ungroup(model,index,id) {
  const n=element(index,id),src=location(model,id);
  if(n[0]!=='g')throw Error('请选择分组');
  if(Object.keys(n[1]).some(k=>!['id','transform','inkscape:label'].includes(k)))throw Error('组含独立外观或裁剪，请先处理组级外观');
  // Protect references to the group itself; child IDs remain in the document.
  const children=n.slice(2);
  assertCanRemove(model,n,true);
  const promoted=children.map((child,k)=>{
    if(!Array.isArray(child)||!n[1].transform)return child;
    const copy=structuredClone(child);
    copy[1].transform=changedParentTransform(model,[...src.path,k+2],src.parentPath);
    return copy;
  });
  return [listSplice(model,src.parentPath,src.i,1,promoted)];
}

// at 只数元素子节点。不能跨过已命名的子树，也不能覆盖已有 ID。
function identify(model,index,{parent,at:route,tag,id}){
  if(!Array.isArray(route)||!route.length||!route.every(i=>Number.isSafeInteger(i)&&i>=0))
    throw Error('identify.at 需要从 0 开始的子节点位置列表');
  const path=parentPathFor(model,parent);
  let node=at(model,path);
  for(const n of route){
    let ordinal=0;
    const i=node.findIndex((c,k)=>k>=2&&Array.isArray(c)&&ordinal++===n);
    if(i<2||node[i][1].id)throw Error('找不到该匿名节点或它已经命名，请重新查询');
    node=node[i];path.push(i);
  }
  if(node[0]!==tag||!shapeTags.includes(tag))throw Error('匿名绘片类型不符，请核对原稿');
  return [setValue(model,[...path,1,'id'],validNewId(index,id))];
}

export function planObjects(model,index,cmd) {
  switch(cmd.op) {
    case 'identify':return identify(model,index,cmd);
    case 'create': {
      const path=parentPathFor(model,cmd.parent), parent=at(model,path), n=makeNode(index,cmd);
      parentAllows(parent,n[0]);
      return [listSplice(model,path,position(parent,cmd.before),0,[n])];
    }
    case 'delete': {
      const src=location(model,cmd.id);assertCanRemove(model,element(index,cmd.id));
      return [listSplice(model,src.parentPath,src.i,1)];
    }
    case 'duplicate': {
      const src=location(model,cmd.id),n=element(index,cmd.id);
      const {result,map}=copiedTree(index,n,cmd.newId??copyId(index,cmd.id));
      const css=externalCopyStyles(model.source.svg,n,map).map(e=>setValue(model,e.path,e.value));
      return [...css,listSplice(model,src.parentPath,src.i+1,0,[result])];
    }
    case 'group':return groupObjects(model,index,cmd);
    case 'ungroup':return ungroup(model,index,cmd.id);
    case 'reparent':case 'reorder':return moveObject(model,index,cmd);
    case 'attr':case 'transform': {
      const a=element(index,cmd.id)[1],name=cmd.op==='transform'?'transform':cmd.name;
      assertAttr(name,cmd.value,index);
      return [{scope:'attr',id:cmd.id,key:name,before:a[name]??null,after:cmd.value}];
    }
    case 'stylesheet':case 'text': {
      if(cmd.op==='stylesheet')checkSheet(cmd.value);
      const path=cmd.sheetIndex===undefined?nodePath(model,cmd.id):sheetPath(model,cmd.sheetIndex);
      const n=at(model,path);
      if(!(cmd.op==='stylesheet'?n[0]==='style':['text','tspan'].includes(n[0])) || typeof cmd.value!=='string')throw Error('文本类型不匹配');
      if(n.slice(2).some(Array.isArray))throw Error('含有文本子元素，请先选择具体文本元素');
      return [listSplice(model,path,2,n.length-2,[cmd.value])];
    }
    default:return null;
  }
}
function sheetPath(model,wanted) {
  let count=0;
  function search(n,path) {
    if(!Array.isArray(n))return;
    if(n[0]==='style' && count++===wanted)return path;
    for(let i=2;i<n.length;i++){const result=search(n[i],[...path,i]);if(result)return result;}
  }
  const path=search(model.source.svg,['source','svg']);if(!path)throw Error('样式表序号无效');
  return path;
}
