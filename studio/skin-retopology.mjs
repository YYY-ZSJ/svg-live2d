import {setValue} from './change-data.mjs';
import {migrateDeforms} from './deform-migration.mjs';
import {topologyId} from './deform-track.mjs';
import {checkCage,validateModeling} from './modeling-check.mjs';
import {lockedAt,normalizedWeights} from './skin-weights.mjs';
import {refineOverlay} from './skin-overlay-refinement.mjs';
import {matchSeams} from './retopology-seams.mjs';
import {transferMap,sameMaterialPoint} from './material-transfer.mjs';
import {removalCheck} from './retopology-recovery.mjs';
import {transferInfluences} from './skin-influences.mjs';

function blendWeights(rows,{from,weights}){
  if(from.length===1)return {...rows[from[0]]};
  const row=new Map();
  from.forEach((id,j)=>{
    for(const [bone,w] of Object.entries(normalizedWeights(rows[id])))row.set(bone,(row.get(bone)??0)+w*weights[j]);
  });
  return normalizedWeights(Object.fromEntries(row));
}

export function migrateSkin(old,mesh,map){
  const skin={...old,mesh};
  if(old.vertexWeights)skin.vertexWeights=map.rows.map(r=>blendWeights(old.vertexWeights,r));
  if(old.bindOffsets)skin.bindOffsets=transferInfluences(old,old.bindOffsets,map);
  if(old.weightLocks){
    skin.weightLocks=Object.fromEntries(Object.entries(old.weightLocks).map(([bone,lock])=>[
      bone,lock===true?true:map.rows.flatMap(({from},i)=>from.every(id=>lockedAt(old,bone,id))?[i]:[])
    ]));
  }
  if(old.foldGuard?.pins)skin.foldGuard={...old.foldGuard,pins:old.foldGuard.pins.map(i=>
    mesh.vertices.findIndex(q=>sameMaterialPoint(q,old.mesh.vertices[i])))};
  return skin;
}

function remapForms(forms,targets){
  return forms.map(f=>{
    const r=targets.get(f.target);
    if(!r||!f.keys.some(k=>k.value.offsets))return f;
    r.report.forms.push(f.id);
    return {...f,keys:f.keys.map(k=>k.value.offsets?{...k,value:{...k.value,offsets:r.vectors(k.value.offsets,{form:f.id,at:k.at})}}:k)};
  });
}

function recordFor(old,mesh,maxDistance,verifyRemoval){
  checkCage(mesh);
  const map=transferMap(old.mesh,mesh.vertices,maxDistance,{keepPrefix:true}),skin=migrateSkin(old,mesh,map);
  const before=topologyId(old),after=topologyId(skin);
  const report={id:old.id,before,after,oldCount:old.mesh.vertices.length,count:mesh.vertices.length,
    projected:map.outside,maxProjection:map.distance,forms:[],tracks:[],maxOffsetError:0};
  // Check the projected fields back at every old material point, including removed vertices.
  const lost=old.mesh.vertices.flatMap((p,i)=>mesh.vertices.some(q=>sameMaterialPoint(p,q))?[]:[i]);
  const reverse=lost.length?transferMap(mesh,lost.map(i=>old.mesh.vertices[i]),Number.MAX_VALUE):null;
  const verify=verifyRemoval&&reverse?removalCheck(old,skin,map,reverse,lost):null;
  report.dropped=lost.length;
  report.uncovered=reverse?.outside??0;
  report.maxWeightError=0;
  if(reverse&&skin.vertexWeights)reverse.rows.forEach((row,j)=>{
    const ref=normalizedWeights(old.vertexWeights[lost[j]]),result=normalizedWeights(blendWeights(skin.vertexWeights,row));
    for(const bone of new Set([...Object.keys(ref),...Object.keys(result)])){
      report.maxWeightError=Math.max(report.maxWeightError,Math.abs((result[bone]??0)-(ref[bone]??0)));
    }
  });
  function vectors(src,key){
    const values=map.vectors(src);
    if(src.some(p=>p[2])){
      const source=src.map(p=>p[2]),extra=transferInfluences(old,source,map);
      verify?.influences(source,extra,key);
      extra.forEach((e,i)=>{if(Object.keys(e).length)values[i].push(e);});
    }
    verify?.vectors(src,values,key);
    if(reverse){
      const recovered=reverse.vectors(values);
      lost.forEach((i,j)=>{
        const [x,y]=src[i],[u,v]=recovered[j];
        report.maxOffsetError=Math.max(report.maxOffsetError,Math.hypot(x-u,y-v));
      });
    }
    return values;
  }
  function scalars(src){
    const values=map.scalars(src);
    verify?.scalars(src,values,'接缝影响笔迹');
    return values;
  }
  return {skin,report,before,after,vectors,scalars};
}

function migrateSeam(seam,records){
  if(!records.has(seam.source)&&!records.has(seam.target))return seam;
  const rule={...seam};
  for(const side of ['source','target']){
    const r=records.get(seam[side]),field=side+'Influence';
    if(r&&seam[field])rule[field]=r.scalars(seam[field]).map(n=>Math.min(1,n));
  }
  return rule;
}

export function planRetopology(model,index,cmd,{verifyRemoval=false}={}){
  const {rig}=model,old=rig.skins?.find(s=>s.id===cmd.id);
  if(!old?.mesh)throw Error('跨拓扑迁移需要原网格');
  checkCage(cmd.mesh);
  const {vertices,triangles,refinements}=cmd.mesh;
  const mesh=cmd.preserveMotion===true?refineOverlay(old.mesh,cmd.mesh):
    structuredClone({vertices,triangles,...refinements&&{refinements}});
  const {meshes,rules}=matchSeams(rig,old,mesh);
  const records=new Map(),targets=new Map(),edits=[];
  function changes(path,items,adapt){
    return items.map((row,j)=>{
      const updated=adapt(row,j);
      if(updated!==row)edits.push(setValue(model,[...path,j],updated));
      return updated;
    });
  }
  const skins=changes(['rig','skins'],rig.skins,s=>{
    if(!meshes.has(s.id))return s;
    const record=recordFor(s,meshes.get(s.id),cmd.maxDistance??0,verifyRemoval);
    if(cmd.preserveMotion===true)record.report.refined=record.report.count-record.report.oldCount;
    records.set(s.id,record);targets.set(s.target,record);
    return record.skin;
  });
  const forms=remapForms(rig.forms??[],targets);
  forms.forEach((f,i)=>{if(f!==rig.forms[i])edits.push(setValue(model,['rig','forms',i],f));});
  const sharedEdges=changes(['rig','sharedEdges'],rig.sharedEdges??[],(_,i)=>migrateSeam(rules[i],records));
  validateModeling({...rig,skins,forms,sharedEdges},index,model.source.svg);
  edits.push(...migrateDeforms(model,records));
  const report=[...records.values()].map(r=>r.report);
  if(cmd.maxError!=null&&(!Number.isFinite(cmd.maxError)||cmd.maxError<0||report.some(r=>r.maxOffsetError>cmd.maxError+1e-8)))
    throw Error('旧顶点的回采位移误差超限，请增加网格密度或调整容差');
  return {edits,report};
}
