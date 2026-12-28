import {meshLinkFrame} from './modeling-mesh-links.mjs';
import {topologyId} from './deform-track.mjs';
import {mul} from './geometry.mjs';
import {externalId} from './interop-spine-tracks.mjs';

export const linkedMesh=r=>r.type==='linkedmesh'||r.type==='mesh'&&r.parent!=null;
const fields=['name','path','width','height','color'];
export function linkTexture(r){
  return Object.fromEntries(fields.filter(k=>Object.hasOwn(r,k)).map(k=>[k,r[k]]));
}

function uvMap(source,target){
  if(!source&&!target)return;
  if(![source,target].every(r=>Array.isArray(r)&&r.length===4&&r.every(Number.isFinite)&&r[2]>0&&r[3]>0))
    throw Error('请为链接和主件同时提供有效的 meshBounds');
  const sx=source[2]/target[2],sy=source[3]/target[3];
  return [sx,0,0,sy,source[0]-sx*target[0],source[1]-sy*target[1]];
}

function parentOf(part,all){
  const visited=new Set([part]);
  let root=part;
  while(root.link){
    const {skin='default',parent}=root.link;
    if(typeof parent!=='string'||!parent)throw Error('链接网格缺少 parent');
    root=all.get(skin??'default')?.get(parent);
    if(!root)throw Error('同槽位缺少链接主件 '+(skin??'default')+'/'+parent);
    if(visited.has(root))throw Error('链接网格形成循环');
    visited.add(root);
  }
  if(visited.size!==2)throw Error('链式链接需要改为直接指向主网格');
  if(!root.mesh||root.mesh.kind)throw Error('链接来源需要是网格');
  return root;
}

export function readLink(part,all,context,losses){
  const {link:r,record}=part,{slot,key,target,skinName,attachment}=record;
  const parent=parentOf(part,all);
  if(r.timelines!==undefined&&typeof r.timelines!=='boolean')throw Error('timelines 需要布尔值');
  const map=uvMap(parent.record.bounds,context.bounds?.[target]);
  const value={id:externalId('SpineLink',slot,key),source:parent.mesh.skin.id,target};
  if(map){value.pinToSource=true;value.materialToSource=map;record.bounds=context.bounds[target];}
  if(r.timelines===false)value.ownDeform=true;
  // Retain only a fingerprint. Unchanged detached meshes can reuse the parent's original UV index order.
  const root=context.space(target)(record.bone).to,rootInverse=parent.mesh.space(record.bone).from;
  const {mesh}=meshLinkFrame(value,{root},{rootInverse,skin:parent.mesh.skin});
  record.detachedTopology=topologyId({target,mesh});
  record.parentTarget=parent.record.target;
  const region=record.region={type:r.type,...linkTexture(r),parent:r.parent};
  if(r.skin!==undefined)region.skin=r.skin;
  if(r.timelines!==undefined)region.timelines=r.timelines;
  if(r.sequence)losses.push(target+' 链接网格序列未映射');
  if(r.color&&r.color!=='ffffffff')losses.push(target+' 链接网格颜色仅保存在交换信息');
  part.command={op:'meshLink.set',value};
  part.mesh={...parent.mesh,skin:{...parent.mesh.skin,id:value.id},skinName,attachment,link:value};
}

export function detachedMaterial(metadata,prior,region){
  const record={region:{...linkTexture(region),type:'mesh'},prior};
  const source=metadata?.regions?.find(r=>r.target===prior?.parentTarget);
  if(source&&prior.detachedTopology){
    for(const k of ['uvs','triangles','hull','edges'])if(k in source.region)record.region[k]=source.region[k];
    record.prior={...prior,topology:prior.detachedTopology,influenceOrder:source.influenceOrder};
  }
  return record;
}

const same=(m,n)=>m.every((v,i)=>Math.abs(v-n[i])<=1e-6);
export function writeLink(link,parent,prior,region,context,metadata){
  if(!parent||parent.kind||parent.link)throw Error('链接需要同槽位的可导出主网格');
  const source=parent.skin.target;
  const first=context.bounds?.[source]??metadata?.regions?.find(r=>r.target===source)?.bounds;
  const second=context.bounds?.[link.target]??prior?.bounds;
  const root=context.indices.keys().next().value,aligned=mul(parent.space(root).from,context.space(link.target)(root).to);
  const mapped=link.materialToSource??aligned;
  if(!same(mapped,uvMap(first,second)??aligned)||!link.pinToSource&&!same(aligned,mapped))
    throw Error('链接网格的材质坐标或最终位置不再与主网格一致');
  const data={type:linkedMesh(region)?region.type:'linkedmesh',...linkTexture(region),parent:parent.attachment};
  if(parent.skinName!=='default'||region.skin!=null)data.skin=parent.skinName;
  if(link.ownDeform||region.timelines!=null)data.timelines=!link.ownDeform;
  return {...parent,data,link,skin:{...parent.skin,id:link.id}};
}
