import {fields} from './ai-cues.mjs';
import {checkedRegion,detailTable} from './ai-objects.mjs';
import {indexTree} from './document-read.mjs';
import {relatedBindings} from './structure-inspection.mjs';
import {layoutGeometry,unionBounds} from './vector-layout-geometry.mjs';
import {boxFilter} from './vector-selection.mjs';
import {declarations} from './vector-style.mjs';

const pageSize=48;
const backdropRatio=.9;

function concealed(a){
  let opacity=a.opacity,visibility=a.visibility;
  if(a.style)for(const d of declarations(a.style)){
    const value=d.value?.replace(/!\s*important\s*$/i,'').trim();
    if(d.name==='opacity')opacity=value;
    if(d.name==='visibility')visibility=value;
  }
  return /^(hidden|collapse)$/i.test(visibility)||/^[+-]?0*\.?0+%?$/.test(opacity);
}

// 每次只给出一层可寻址对象。穿过没有 ID 的包装，计入无法单独选中的画笔。
// 即使绑定在不可见的后代上，上层也不能当作干净的新目标。
function catalog(model){
  const index=indexTree(model.source.svg),refs=new Map(),byId=new Map();
  for(const {type,id,targets} of relatedBindings(model,index))
    for(const target of targets)if(!refs.has(target))refs.set(target,[type,id]);
  const {entries,unnamed}=layoutGeometry(model,index,{includeUnnamed:true});
  const anonymous=new Map(unnamed.map(r=>[r.node,r]));
  let root,css=false;
  function visit(node,parent,blocked){
    const [tag,a]=node,id=a.id,entry=entries.get(id);
    if(tag==='style')css=true;
    const suppressed=blocked||concealed(a);
    let owner=parent;
    if(entry||!parent){
      owner={id,tag,parent,children:[],hidden:suppressed,entry,unnamed:0,ref:refs.get(id)};
      if(id)byId.set(id,owner);
      if(parent)parent.children.push(owner);else root=owner;
    }else if(anonymous.has(node))owner.unnamed++;
    let below=0;
    for(let i=2;i<node.length;i++)if(Array.isArray(node[i]))below+=visit(node[i],owner,suppressed);
    if(owner!==parent)owner.below=below;
    return below+Number(refs.has(id));
  }
  visit(model.source.svg,null,false);
  return {root,byId,css,anonymous};
}

function regionOf([x,y,r,b]){
  return [x,y,r-x,b-y].map(v=>+v.toFixed(2));
}

function rowFor(item){
  const {id,tag,children,entry,hidden,below}=item;
  const row={id,tag};
  if(entry.bounds)row.region=regionOf(entry.bounds);
  else row.check=entry.error??'没有可测轮廓';
  if(children.length)row.children=children.length;
  if(hidden)row.hiddenHint=true;
  if(below)row.boundBelow=below;
  for(let p=item;p;p=p.parent)if(p.ref){
    row.binding=p===item?p.ref:[...p.ref,p.id];
    break;
  }
  row.candidate=Boolean(row.region&&!row.binding&&!below&&!hidden);
  return row;
}

function nearlyCovers(bounds,area){
  if(!bounds||!area)return false;
  const [x,y,r,b]=area;
  return r>x&&b>y&&(bounds[2]-bounds[0])>=(r-x)*backdropRatio&&(bounds[3]-bounds[1])>=(b-y)*backdropRatio;
}

// 只报告结构线索。后续图层共同占据相近范围，普通填色与描边对不算大衬底。
function behind(scope){
  const found=[];
  for(let group=scope,branch;group;branch=group,group=group.parent){
    const siblings=group.children.filter(c=>!c.hidden&&c.entry.bounds);
    if(siblings.length<2)continue;
    const all=unionBounds(siblings.map(c=>c.entry.bounds));
    let front=null,parts=0,behindBranch=!branch;
    for(let i=siblings.length-1;i>=0;i--){
      const item=siblings[i],box=item.entry.bounds;
      if(behindBranch&&parts>1&&nearlyCovers(front,all)&&nearlyCovers(box,all)&&rowFor(item).candidate){
        found.push(item.id);
        break;
      }
      if(item===branch)behindBranch=true;
      front=unionBounds([front,box]);
      parts+=item.children.length||1;
    }
  }
  return found;
}

// 没有组名时，取框内最高一层完整对象。只框到一个组时可直接看其子层。
function inFrame(scope,region,inside,descend){
  const [x,y,w,h]=checkedRegion(region),match=boxFilter([x,y,x+w,y+h],inside?'contains':'intersects');
  const hits=[],errors=[];
  function scan(item){
    const {bounds,error}=item.entry;
    if(error)errors.push(item);
    if(match(bounds))hits.push(item);
    else if(descend)item.children.forEach(scan);
  }
  scope.children.forEach(scan);
  const unresolved=errors.length?{count:errors.length,id:errors[0].id,error:errors[0].entry.error}:undefined;
  const [one]=hits;
  if(descend&&hits.length===1&&one.children.length&&!one.hidden&&!one.ref&&!one.unnamed)
    return {scope:one,matches:one.children,unresolved};
  return {scope,matches:hits,unresolved};
}

function unnamedParts(scope,model,anonymous,css,{region,inside,cursor=0,limit=pageSize}){
  const rows=[];
  let match;
  if(region!==undefined){
    const [x,y,w,h]=checkedRegion(region);
    match=boxFilter([x,y,x+w,y+h],inside?'contains':'intersects');
  }
  function scan(parent,path){
    let position=0;
    for(const child of parent.slice(2)){
      if(!Array.isArray(child))continue;
      const at=[...path,position++],[tag,attrs]=child;
      if(attrs.id)continue;
      const entry=anonymous.get(child);
      if(!entry){scan(child,at);continue;}
      if(match&&!match(entry.bounds))continue;
      rows.push([at,tag,entry.bounds?regionOf(entry.bounds):null,attrs.fill??null,attrs.stroke??null]);
    }
  }
  scan(scope.entry?.node??model.source.svg,[]);
  const end=cursor+limit;
  return {revision:model.revision,parts:scope.id??true,total:rows.length,cols:['at','tag','region','fill','stroke'],
    rows:rows.slice(cursor,end),...css&&{css:true},...rows.length>end&&{next:end}};
}

export function findParts(model,request){
  const {parts,region,inside=false,cursor=0,limit=pageSize,kind='nodes',unnamed=false}=fields(request,
    ['parts','kind','region','inside','cursor','limit','unnamed'],'find');
  if(kind!=='nodes'||parts!==true&&(typeof parts!=='string'||!parts.trim()))
    throw Error('find.parts 需要 true 或原画组 ID，仅适用 nodes');
  if(typeof inside!=='boolean'||inside&&region===undefined)throw Error('inside 是区域查询的布尔选项');
  if(!Number.isSafeInteger(cursor)||cursor<0||!Number.isInteger(limit)||limit<1||limit>pageSize)
    throw Error('cursor 从 0 开始，limit 为 1 至 '+pageSize+' 的整数');
  if(typeof unnamed!=='boolean')throw Error('unnamed 是布尔选项');
  const {root,byId,css,anonymous}=catalog(model);
  let scope=parts===true?root:byId.get(parts);
  if(parts===true){
    while(scope.children.length===1&&!scope.unnamed&&!scope.children[0].ref&&scope.children[0].entry.group)
      scope=scope.children[0];
  }else if(!scope||scope!==root&&!scope.entry.group)throw Error('找不到可查的原画组 '+parts);
  if(unnamed)return unnamedParts(scope,model,anonymous,css,request);
  let matches=scope.children,unresolved;
  if(region!==undefined)({scope,matches,unresolved}=inFrame(scope,region,inside,inside&&parts===true));
  const rows=matches.slice(cursor,cursor+limit).map(item=>{
    const row=rowFor(item);
    if(item.parent!==scope)row.parent=item.parent.id;
    return row;
  });
  const back=behind(scope);
  return {revision:model.revision,parts:scope.id??true,total:matches.length,unresolved,...detailTable(rows),
    ...scope.unnamed&&{unnamed:scope.unnamed},...css&&{css:true},
    ...back.length&&{behind:back,hint:'未查到绑定的大后层，仅比较原画外框。用 see 或 pick 复核。'},
    ...matches.length>cursor+limit&&{next:cursor+limit}};
}
