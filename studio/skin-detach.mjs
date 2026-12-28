import {listSplice} from './change-data.mjs';
import {sourceSpaces} from './binding-anchors.mjs';
import {at,invert,mul,unit} from './geometry.mjs';
import {meshLinkFrame,meshLinkSource} from './modeling-mesh-links.mjs';
import {vertexWeights} from './skin-weights.mjs';
import {residuals,transformInfluences} from './skin-influences.mjs';
import {defaultMinimumRatio} from './skin-fold-guard.mjs';
import {topologyId} from './deform-track.mjs';

const determinant=m=>m[0]*m[3]-m[1]*m[2];
const same=(a,b)=>a.every((v,i)=>Math.abs(v-b[i])<1e-8);
function freeId(list,base){
  const names=new Set(list.map(r=>r.id));
  let id=base,i=1;
  while(names.has(id))id=base+'-'+(++i);
  return id;
}

function detachFrame(model,link,master){
  const spaces=sourceSpaces(model.source.svg);
  const source=spaces.get(master.target).local,root=spaces.get(link.target).local;
  const frame=meshLinkFrame(link,{root},{skin:master,rootInverse:invert(source)});
  if(!same(frame.rootToRoot,unit))throw Error('材质已在骨骼运动后单独变换。请先对齐材质或勾选保持主件位置和尺寸');
  const local=mul(invert(root),source),linear=[...local.slice(0,4),0,0];
  const material=link.materialToSource?invert(link.materialToSource):local;
  return {mesh:frame.mesh,local,vector:p=>at(linear,p),material};
}

// UVs follow the material. Each bone's rest sample follows the original physical surface instead.
function detachSkin(link,master,id,{mesh,local,material}){
  const skin={...master,id,target:link.target,mesh:{...master.mesh,...mesh}};
  if(link.render)skin.render=link.render;else delete skin.render;
  if(!master.weights&&!master.vertexWeights&&!same(material,local))
    throw Error('不同尺寸的纯变形材质需要先给主件绑定运动骨');
  const bind=master.mesh.vertices.map(([x,y],i)=>{
    const row=master.bindOffsets?.[i],ids=Object.keys(vertexWeights(master,i)??{});
    const points=ids.map(id=>{
      const [dx,dy]=row?.[id]??[0,0];
      return at(local,[x+dx,y+dy]);
    });
    return residuals(ids,points,mesh.vertices[i]);
  });
  if(bind.some(r=>Object.keys(r).length))skin.bindOffsets=bind;else delete skin.bindOffsets;
  if(master.foldGuard){
    const g=master.foldGuard,scale=determinant(local)/determinant(material);
    if(scale<=0||g.joint&&!same(material,local))throw Error('请先对齐关节保护网格与材质坐标');
    skin.foldGuard={...g,minRatio:(g.minRatio??defaultMinimumRatio)*scale};
  }
  return skin;
}

function detachForms(forms,master,skin,{vector}){
  const added=[];
  for(const f of forms??[]){
    if(f.target!==master.target)continue;
    if(f.arc||f.keys.some(k=>k.value.angle||k.value.scale))throw Error('请先将关键形的旋转、缩放或弧形运动转为顶点修形 '+f.id);
    if(!f.keys.some(k=>k.value.move||k.value.offsets))continue;
    const keys=f.keys.map(k=>{
      const {move,offsets}=k.value,value={};
      if(move)value.move=vector(move);
      if(offsets)value.offsets=offsets.map(vector);
      return {...k,value};
    });
    const id=freeId([...forms,...added],f.id+'-'+skin.id);
    added.push({...f,id,target:skin.target,keys});
  }
  return added;
}

function detachTracks(model,edits,link,skin,{vector}){
  const topology=topologyId(skin),target=link.ownDeform?link.id:link.source;
  function offset(p){
    const v=vector(p);
    if(p[2])v.push(transformInfluences(p[2],vector,id=>id));
    return v;
  }
  function add(owner,path){
    const rows=owner.propertyTracks??[],i=rows.findIndex(r=>r.kind==='deform'&&r.target===target);
    if(i<0)return;
    const row=rows[i],id=link.ownDeform?row.id:freeId(rows,row.id+'-'+skin.id);
    const keys=row.keys.map(([t,points,...tail])=>[t,points.map(offset),...tail]);
    const next={...row,id,keys,topology,target:skin.id};
    edits.push(listSplice(model,[...path,'propertyTracks'],link.ownDeform?i:rows.length,link.ownDeform?1:0,[next]));
  }
  add(model.animation,['animation']);
  model.animation.clips?.forEach((clip,i)=>add(clip,['animation','clips',i]));
}

export function detachMesh(model,link){
  const {rig}=model;
  if(!link||link.sourceKind==='curve')throw Error('解除并复制需要已有的蒙皮网格链接');
  const master=meshLinkSource(rig,link);
  if(rig.sharedEdges?.some(s=>s.target===master.id||s.source===master.id)||
     rig.deformers?.some(d=>d.targets?.includes(master.target))||rig.physics?.some(p=>p.target===master.target))
    throw Error('主件还有共享边、变形器或物理绑定，请保留链接或先拆分这些控制');
  const id=freeId([...rig.skins,...rig.meshLinks.filter(l=>l!==link)],link.id);
  const frame=detachFrame(model,link,master),skin=detachSkin(link,master,id,frame);
  const edits=[listSplice(model,['rig','meshLinks'],rig.meshLinks.indexOf(link),1),
    listSplice(model,['rig','skins'],rig.skins.length,0,[skin])];
  const added=detachForms(rig.forms,master,skin,frame);
  if(added.length)edits.push(listSplice(model,['rig','forms'],rig.forms.length,0,added));
  detachTracks(model,edits,link,skin,frame);
  return edits;
}
