import {extensionBounds} from './skin-extend.mjs';
import {reimportOutlines} from './reimport-outlines.mjs';
import {reimportSpaces} from './reimport-space.mjs';
import {localGeometry} from './vector-layout-geometry.mjs';
import {indexTree,walk} from './document-read.mjs';
import {passiveSvgIssue,svgCanvas} from './svg-support.mjs';
import {pathSegments} from './path-data.mjs';
import {setValue} from './change-data.mjs';
import {requireVectorArt} from '../svg-live2d/template/vector-art.mjs';

export function revisionCommand(model,source,generatedIds){
  if(JSON.stringify(source.processingInstructions??[])!==JSON.stringify(model.source.processingInstructions??[]))
    throw Error('换稿变更了外部样式表声明，请先对齐 SVG 样式');
  return {op:'source.reimport',svg:source.svg,name:source.name,generatedIds};
}

function incoming(svg,remap,old){
  if(svg?.[0]!=='svg')throw Error('请选择分层 SVG 文件');
  const tree=structuredClone(svg),index=indexTree(tree);
  const mapped=new Map(Object.entries(remap??{}));
  for(const [from,to] of mapped)if(!index.has(from)||!old.has(to))throw Error('找不到新旧映射 '+from+' → '+to);
  const ref=id=>mapped.get(id)??id;
  const rewrite=s=>s.replace(/url\(\s*(['"]?)#([^\s'")]+)\1\s*\)/g,(_,q,id)=>'url(#'+ref(id)+')');
  walk(tree,([tag,attrs,...children])=>{
    const issue=passiveSvgIssue(tag.split(':').at(-1),attrs);
    if(issue)throw Error(issue);
    if(attrs.id)attrs.id=ref(attrs.id);
    for(const [key,value] of Object.entries(attrs)){
      if(typeof value!=='string')throw Error('SVG 属性必须是字符串 '+key);
      if(['href','xlink:href'].includes(key)&&value.startsWith('#'))attrs[key]='#'+ref(value.slice(1));
      else if(value.includes('url('))attrs[key]=rewrite(value);
    }
    if(tag==='style'&&[...mapped.keys()].some(id=>children.join('').includes('#'+id)))
      throw Error('样式表中仍有改名对象的选择器，请同步修改样式表');
  });
  indexTree(tree);
  return tree;
}

function parents(tree){
  const map=new Map();
  walk(tree,node=>{
    for(const child of node.slice(2))if(Array.isArray(child)&&child[1].id)map.set(child[1].id,node);
  });
  return map;
}

// Preserve the incoming paint order and coordinate system. Crossing another
// drawing or a parent here would silently change both stacking and transforms.
function regroupLayers(tree,old,regroup){
  const index=indexTree(tree),parent=parents(tree),taken=new Set();
  for(const [id,names] of Object.entries(regroup)){
    if(!old.has(id)||index.has(id)||old.get(id)[0]==='svg')throw Error('请指定已拆开的原图层 '+id);
    if(!Array.isArray(names)||names.length<2)throw Error('重组至少需要两个新图层 '+id);
    const owner=parent.get(names[0]),nodes=names.map(name=>{
      if(!owner||!index.has(name)||parent.get(name)!==owner||taken.has(name))
        throw Error('重组需要同一父组内未重复使用的图层 '+name);
      taken.add(name);return index.get(name);
    });
    const positions=nodes.map(node=>owner.indexOf(node)),start=Math.min(...positions);
    if(Math.max(...positions)-start+1!==names.length)throw Error('重组不能跨越未选中的图层 '+id);
    const group=['g',{id},...owner.slice(start,start+names.length)];
    owner.splice(start,names.length,group);
  }
}

// Stop at stable IDs. A change to a named child belongs to that child, while
// anonymous geometry, text and sibling order belong to the nearest named layer.
function layerContent(node,anonymous){
  function visit(value){
    if(!Array.isArray(value))return value;
    const [tag,attrs,...children]=value;
    if(value!==node&&attrs.id&&!anonymous.has(attrs.id))return [attrs.id];
    const names=Object.keys(attrs).filter(k=>k!=='id'||!anonymous.has(attrs[k])).sort();
    return [tag,names.map(k=>[k,attrs[k]]),...children.map(visit)];
  }
  return JSON.stringify(visit(node));
}

function topology(node){
  const [tag,a]=node;
  if(tag==='path')return pathSegments(a.d??'').map(s=>s.type).join('');
  if(tag==='polygon'||tag==='polyline')return a.points?.trim().split(/[\s,]+/).length;
}

function keepLayer(id,original,tree,oldParents,newParents,fresh){
  const prior=oldParents.get(id),container=prior===original?tree:fresh.get(prior?.[1].id);
  if(!container||!prior)throw Error('无法保留 '+id+'，请先处理父层');
  const existing=fresh.get(id),current=newParents.get(id);
  if(existing)current.splice(current.indexOf(existing),1);
  const i=prior.findIndex(v=>Array.isArray(v)&&v[1].id===id);
  const next=prior.slice(i+1).find(v=>Array.isArray(v)&&newParents.get(v[1].id)===container);
  const at=next?container.indexOf(fresh.get(next[1].id)):container.length;
  container.splice(at,0,structuredClone(prior[i]));
}

export function sourceDiff(model,{svg,remap,regroup,refs,skip=[],accept=[],keepSpace=[],generatedIds=[]}){
  const original=model.source.svg,old=indexTree(original),tree=incoming(svg,remap,old);
  const attrs=original[1],target=tree[1];
  if(attrs.viewBox!==target.viewBox||(!attrs.viewBox&&(attrs.width!==target.width||attrs.height!==target.height))){
    const before=attrs.viewBox||attrs.width||attrs.height?svgCanvas(attrs):model.view;
    const after=svgCanvas(target);
    if(before.some((v,i)=>Math.abs(v-after[i])>Number.EPSILON*Math.max(1,Math.abs(v))*4))
      throw Error('原稿画幅改变，请先对齐 viewBox 和坐标系');
  }
  for(const id of accept)if(!old.has(id))throw Error('无法接受未知原图层 '+id);
  const oldParents=parents(original);
  const skipped=new Set(skip),unstable=new Set(generatedIds.filter(id=>!Object.hasOwn(remap??{},id)));
  if(regroup&&Object.keys(regroup).length)regroupLayers(tree,old,regroup);
  for(const id of skipped)if(!old.has(id)||old.get(id)===original)throw Error('无法跳过原稿根节点或未知对象 '+id);
  // Restore a skipped parent as a unit, regardless of the order in the dialog.
  for(const id of old.keys()){
    if(!skipped.has(id))continue;
    let parent=oldParents.get(id);
    while(parent&&parent!==original&&!skipped.has(parent[1].id))parent=oldParents.get(parent[1].id);
    if(!parent||parent===original)keepLayer(id,original,tree,oldParents,parents(tree),indexTree(tree));
  }
  const fresh=indexTree(tree),newParents=parents(tree),added=[],changed=[],conflicts=[];
  const {changed:moved,aligned}=reimportSpaces(model,tree,old,fresh,keepSpace,skipped);
  const outlines=reimportOutlines(model,tree,old,fresh,{refs,accept,skipped});
  const fitted=new Set(outlines.notes.map(r=>r.id));
  const anonymous=new Set([...unstable].filter(id=>!old.has(id)));
  for(const id of fresh.keys())if(!old.has(id)&&!anonymous.has(id))added.push(id);
  for(const [id,prior] of old){
    const node=fresh.get(id);
    if(!node){conflicts.push({id,reason:'缺失、改名或拆层',missing:true});continue;}
    const modified=layerContent(prior,anonymous)!==layerContent(node,anonymous);
    let reason=unstable.has(id)&&!skipped.has(id)&&modified?'自动编号对应的内容改变，请核对映射':
      node[0]!==prior[0]?'类型变化':
      newParents.get(id)?.[1].id!==oldParents.get(id)?.[1].id?'父层变化':
      !outlines.groups.has(id)&&topology(node)!==topology(prior)?'路径拓扑变化':null;
    if(moved.has(id))reason=(reason?reason+'，':'')+'蒙皮组坐标变化。保留原坐标用 keepSpace，采用新坐标用 accept';
    const issue=outlines.issues.get(id);
    if(issue)conflicts.push({id,...issue});
    else if(reason&&!accept.includes(id))conflicts.push({id,reason});
    if(reason||modified||issue||fitted.has(id))changed.push(id);
  }
  requireVectorArt({svg:tree},{allowDraft:true});
  return {svg:tree,added,changed,conflicts,aligned,...outlines.notes.length&&{outlines:outlines.notes},
    ...outlines.changes.length&&{outlineChanges:outlines.changes},automatic:[...anonymous].filter(id=>fresh.has(id))};
}

// 只比较静止轮廓与外接矩形，不据此断言蒙版、笔触或运动结果无裁切。
export function meshCoverage(model,svg=model.source.svg){
  const skins=model.rig.skins?.filter(s=>s.mesh)??[];
  if(!skins.length)return [];
  const measured=localGeometry({view:model.view,source:{svg}},indexTree(svg),skins.map(s=>s.target));
  const issues=[];
  for(const {id,target,mesh} of skins){
    const row=measured.get(target);
    if(!row?.bounds||row.error)issues.push({id,target,reason:'需手工核对范围'});
    else if(extensionBounds(mesh.vertices,row.bounds))issues.push({id,target,reason:'轮廓越过网格'});
  }
  return issues;
}

export function reimportSource(model,cmd){
  const {svg,conflicts,outlineChanges=[]}=sourceDiff(model,cmd);
  if(conflicts.length)throw Error('原稿冲突，请先映射或跳过 '+conflicts.map(c=>c.id+' '+c.reason).join('、'));
  const changes=outlineChanges.map(({index,value})=>setValue(model,['rig','outlines',index],value));
  if(JSON.stringify(svg)===JSON.stringify(model.source.svg))return changes;
  const {sha256,...source}=model.source;
  return [setValue(model,['source'],{...source,svg,name:cmd.name??source.name}),...changes];
}
