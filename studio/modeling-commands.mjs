import {setValue,listSplice} from './change-data.mjs';
import {automaticWeights,reparentBone} from './skeleton.mjs';
import {anchoredVertices} from './skin-fold-guard.mjs';
import {applyAutoWeights,brushWeights,lockWeights,protectLocks,weightAt} from './skin-weights.mjs';
import {checkOutfits} from './modeling-outfits.mjs';
import {generateCorners} from './form-corners.mjs';
import {editTopology} from './skin-topology.mjs';
import {detachMesh} from './skin-detach.mjs';
import {localDeforms,releasedDeforms} from './deform-migration.mjs';
import {planRetopology} from './skin-retopology.mjs';
import {offsetChanges,releaseChanged} from './skin-refinement.mjs';
import {at,unit} from './geometry.mjs';
import {checkCageBounds,regularCage} from './keyforms.mjs';
import {maxGridCells} from './material-grid.mjs';
import {modelingCollections,validateModeling} from './modeling-check.mjs';
import {prepareCurve} from './modeling-curve-fit.mjs';
import {growWarp,brushWarp} from './warp-edit.mjs';
import {reparentDeformer} from './modeling-deformers.mjs';
import {chainFromRest} from './modeling-chain.mjs';
import {regionSkin} from './skin-regions.mjs';

function weightsFor(model,vertices,cmd) {
  const {localToRoot=unit,bones,influences=4,falloff=2}=cmd;
  if (!Array.isArray(localToRoot)||localToRoot.length!==6||!localToRoot.every(Number.isFinite)||Math.abs(localToRoot[0]*localToRoot[3]-localToRoot[1]*localToRoot[2])<1e-9) throw Error('局部到静止 SVG 的矩阵无效');
  if (!(Number.isInteger(influences)&&influences>=1&&Number.isFinite(falloff)&&falloff>0)) throw Error('自动权重衰减或最大骨数无效');
  if (bones!=null&&(!Array.isArray(bones)||!bones.every(id=>(model.rig.bones??[]).some(b=>b.id===id)))) throw Error('自动权重候选骨骼不存在');
  return automaticWeights(model.rig.bones??[],vertices.map(p=>at(localToRoot,p)),{bones,influences,falloff});
}
function axisCells(value,start,span,name){
  if(!Array.isArray(value)){
    if(!Number.isInteger(value)||value<1||value>maxGridCells)throw Error('网格每轴支持 1 到 '+maxGridCells+' 个单元');
    return value;
  }
  if(!value.length||value.length>=maxGridCells)throw Error(name+' 需要 1 到 '+(maxGridCells-1)+' 条内部切线，无切线请填 1');
  let previous=start;
  for(const [i,p] of value.entries()){
    if(!Number.isFinite(p)||p<=previous||p>=start+span)throw Error(name+'['+i+'] 切线须严格递增且在局部 bounds 内，不含两端');
    previous=p;
  }
  return value.length+1;
}

function makeAutoSkin(model,value,cmd) {
  const {bounds,cols=2,rows=2}=cmd;checkCageBounds(bounds);
  const nx=axisCells(cols,bounds[0],bounds[2],'cols'),ny=axisCells(rows,bounds[1],bounds[3],'rows');
  const cutX=Array.isArray(cols),cutY=Array.isArray(rows);
  if((cutX||cutY)&&(cmd.mesh!==undefined||value.mesh!==undefined))throw Error('切线网格与自带 mesh 只能选一种');
  const mesh=cmd.mesh?structuredClone(cmd.mesh):regularCage(...bounds,nx,ny);
  // 复用规则网格的行序和三角形，只替换指定轴的内部坐标，再按实际位置分配权重。
  if(cutX||cutY)for(const [i,p] of mesh.vertices.entries()){
    const x=i%(nx+1),y=Math.floor(i/(nx+1));
    if(cutX&&x>0&&x<nx)p[0]=cols[x-1];
    if(cutY&&y>0&&y<ny)p[1]=rows[y-1];
  }
  return {...value,mesh,vertexWeights:weightsFor(model,mesh.vertices,cmd)};
}
function rebindSkin(model,skin,cmd) {
  if (!skin.mesh) throw Error('只有已有网格可重新绑定');
  let mesh=skin.mesh;
  if (cmd.bounds) {
    checkCageBounds(cmd.bounds);
    const xs=mesh.vertices.map(p=>p[0]),ys=mesh.vertices.map(p=>p[1]);
    const left=Math.min(...xs),top=Math.min(...ys),w=Math.max(...xs)-left,h=Math.max(...ys)-top;
    const [x,y,width,height]=cmd.bounds;
    mesh={...mesh,vertices:mesh.vertices.map(([a,b])=>[x+(a-left)*width/w,y+(b-top)*height/h])};
  }
  if (!cmd.bounds&&!cmd.reweight) throw Error('请指定新边界或重新计算权重');
  return cmd.reweight?{...skin,mesh,vertexWeights:applyAutoWeights(skin,weightsFor(model,mesh.vertices,cmd))}:{...skin,mesh};
}

function bindDeformer(model,index,path,items,i,cmd) {
  if(i<0||!index.has(cmd.target))throw Error('请指定已有变形器和源 SVG 绘图对象');
  const d=items[i],skins=[...(model.rig.skins??[])],edits=[];
  if(d.targets.includes(cmd.target))throw Error('对象已绑定到此变形器 '+cmd.target);
  const si=skins.findIndex(s=>s.target===cmd.target),s=skins[si];
  if(cmd.bounds&&!s?.mesh&&!(model.rig.curves??[]).some(c=>c.target===cmd.target)){
    checkCageBounds(cmd.bounds);
    const {cols=4,rows=4}=cmd;
    if(![cols,rows].every(n=>Number.isInteger(n)&&n>=1&&n<=32))throw Error('材料网格每轴支持 1 到 32 个单元');
    const value={...s,id:s?.id??cmd.skinId??('material-'+cmd.target),target:cmd.target,mesh:regularCage(...cmd.bounds,cols,rows)};
    skins.splice(si<0?skins.length:si,si<0?0:1,value);
    edits.push(model.rig.skins?listSplice(model,['rig','skins'],si<0?skins.length-1:si,si<0?0:1,[value]):setValue(model,['rig','skins'],skins));
  }
  items[i]={...d,targets:[...d.targets,cmd.target]};
  validateModeling({...model.rig,skins,deformers:items},index,model.source.svg);
  return [...edits,listSplice(model,path,i,1,[items[i]])];
}

export function planModeling(model,index,cmd) {
  const [name,action,...extra]=String(cmd.op).split('.'),collection=modelingCollections[name];
  if (!Object.hasOwn(modelingCollections,name)) return null;
  if (extra.length) throw Error('建模命令名无效');
  const path=['rig',collection],old=model.rig[collection]??[],list=[...old];
  if(name==='form'&&action==='corners'){
    const ids=cmd.ids??[cmd.id];
    if(!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length)throw Error('请选择不重复的关键形');
    return ids.flatMap(id=>{
      const i=old.findIndex(f=>f.id===id);
      if(i<0)throw Error('找不到关键形 '+id);
      const next=generateCorners(old[i],cmd);
      return next.keys.every((k,j)=>k===old[i].keys[j])?[]:[listSplice(model,path,i,1,[next])];
    });
  }
  if(name==='skeleton'&&action==='chain'){
    const added=chainFromRest(old,cmd),bones=[...old,...added];
    validateModeling({...model.rig,bones},index,model.source.svg);
    return [Object.hasOwn(model.rig,collection)?listSplice(model,path,old.length,0,added):setValue(model,path,bones)];
  }
  if(name==='outfit'&&action==='use'){
    checkOutfits({...model.rig,outfitStack:cmd.ids});
    if(!Array.isArray(cmd.ids))throw Error('套装穿戴顺序需要数组');
    return [setValue(model,['rig','outfitStack'],cmd.ids)];
  }
  const id=cmd.id??cmd.value?.id;
  if (typeof id!=='string'||!id.length) throw Error('建模操作需要稳定 ID');
  const i=list.findIndex(e=>e.id===id);
  if(name==='deformer'&&action==='bind')return bindDeformer(model,index,path,list,i,cmd);
  if(name==='meshLink'&&action==='detach')return detachMesh(model,old[i]);
  if(name==='skin'&&action==='retopology')return planRetopology(model,index,cmd).edits;
  if(name==='skin'&&action==='topology'){
    const oldForms=model.rig.forms??[],next=editTopology(old[i],cmd,oldForms);
    list[i]=next.skin;validateModeling({...model.rig,skins:list,forms:next.forms},index,model.source.svg);
    const edits=[listSplice(model,path,i,1,[next.skin]),...localDeforms(model,old[i],next)];
    next.forms.forEach((f,j)=>{if(f!==oldForms[j])edits.push(listSplice(model,['rig','forms'],j,1,[f]));});
    return edits;
  }
  if(name==='skin'&&['weight','brush','lock'].includes(action)&&!(model.rig.bones??[]).some(b=>b.id===cmd.bone))throw Error('权重引用的骨骼不存在 '+cmd.bone);
  if(name==='form'&&action==='influence'){
    const form=old[i],axis=form?.axes.findIndex(a=>a.parameter===cmd.parameter);
    if(form==null||axis<0||!Object.hasOwn(cmd,'range'))throw Error('请指定已有关键形状、所属参数轴及影响范围；清除时 range 设为 null');
    const next={...form.axes[axis]};
    if(cmd.range===null)delete next.influence;else next.influence=structuredClone(cmd.range);
    return [listSplice(model,[...path,i,'axes'],axis,1,[next])];
  }
  if(name==='constraint'&&action==='move'){
    if(i<0||!Number.isSafeInteger(cmd.index)||cmd.index<0||cmd.index>=list.length)throw Error('约束排序位置不存在');
    const first=Math.min(i,cmd.index),count=Math.abs(i-cmd.index)+1;
    const [item]=list.splice(i,1);list.splice(cmd.index,0,item);
    return [listSplice(model,path,first,count,list.slice(first,first+count))];
  }
  let value;
  if(name==='skin'&&action==='bindRegions')value=regionSkin(model,index,cmd,old[i]);
  else if (action==='set'||(name==='skin'&&action==='auto')||(name==='curve'&&action==='fromSpine')) {
    if (!cmd.value||typeof cmd.value!=='object'||Array.isArray(cmd.value)||(cmd.value.id!=null&&cmd.value.id!==id)) throw Error('建模条目需要一致的 ID 和配置');
    value={...structuredClone(cmd.value),id};
    if (action==='auto') value=makeAutoSkin(model,value,cmd);
    if (name==='curve'&&(action==='fromSpine'||cmd.fit)) value=prepareCurve(model,index,cmd,value);
  } else {
    if (i<0) throw Error('找不到建模条目 '+id);
    if (action==='remove') value=null;
    else if(name==='skeleton'&&action==='reparent')value=reparentBone(old,id,cmd.parent,cmd.keepWorld??true);
    else if(name==='deformer'&&action==='grow')value=growWarp(old[i],cmd);
    else if(name==='deformer'&&action==='brush')value=brushWarp(old[i],cmd);
    else if(name==='deformer'&&action==='reparent')value=reparentDeformer(old,id,cmd.parent,cmd.keepWorld??true);
    else if (name==='skin'&&action==='rebind') value=rebindSkin(model,old[i],cmd);
    else if (name==='skin'&&action==='weight') value=weightAt(old[i],cmd);
    else if (name==='skin'&&action==='brush') value=brushWeights(old[i],cmd,cmd.keepPins?anchoredVertices(old[i],model.rig.sharedEdges):null);
    else if (name==='skin'&&action==='lock') value=lockWeights(old[i],cmd);
    else if (name==='slot'&&action==='select') value={...old[i],active:cmd.choice};
    else if (['form','deformer','outline'].includes(name)&&action==='key') {
      if (!Array.isArray(cmd.at)) throw Error('需要指定关键形状格点');
      const keys=old[i].keys.filter(k=>k.at.join(',')!==cmd.at.join(','));
      if (cmd.value!=null) keys.push({at:cmd.at,value:cmd.value}); value={...old[i],keys};
    } else throw Error('未知建模命令 '+cmd.op);
  }
  const changes=[];
  if(name==='skin'&&i>=0&&value&&action!=='lock'){
    const input=value;
    value=releaseChanged(input,old[i]);protectLocks(old[i],value);
    changes.push(...releasedDeforms(model,old[i],input,value));
  }
  list.splice(i<0?list.length:i,i<0?0:1,...(value==null?[]:[value]));
  const rig={...model.rig,[collection]:list};
  if(name==='form'&&rig.skins?.some(s=>s.mesh?.refinements?.length)){
    rig.skins=rig.skins.map((s,j)=>{
      if(!s.mesh?.refinements?.length||![old[i]?.target,value?.target].includes(s.target))return s;
      const from=old[i]?.target===s.target?old[i]:null,to=value?.target===s.target?value:null;
      const result=releaseChanged(s,s,offsetChanges(from,to));
      if(result!==s)changes.push(listSplice(model,['rig','skins'],j,1,[result]),...localDeforms(model,s,{skin:result}));
      return result;
    });
  }
  if(name==='outfit'&&action==='remove'&&rig.outfitStack?.includes(id)){
    rig.outfitStack=rig.outfitStack.filter(item=>item!==id);changes.push(setValue(model,['rig','outfitStack'],rig.outfitStack));
  }
  validateModeling(rig,index,model.source.svg);
  if (!Object.hasOwn(model.rig,collection)) return [...changes,setValue(model,path,list)];
  return [...changes,listSplice(model,path,i<0?old.length:i,i<0?0:1,value==null?[]:[value])];
}
