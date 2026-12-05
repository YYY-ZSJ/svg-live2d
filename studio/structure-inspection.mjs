import {sourceFingerprint} from './source-identity.mjs';
import {boundsAxis} from './structure-commands.mjs';

function candidates(part,structure,fingerprint){
  const options=[],fallback=boundsAxis(part.bounds);
  function add(id,label,origin,kind,axis,evidence,fp){
    const value={kind,owner:part.owner??null,axis:axis??null};
    options.push({id,label,origin,value,displayAxis:axis??fallback,evidence:evidence??[],sourceState:!fp?'unrecorded':fp===fingerprint?'current':'stale'});
  }
  const source=structure.sourceFingerprint,current=part.confirmation?part.confirmation.sourceFingerprint:source;
  add('current','当前记录',part.confirmation?'local-review':part.origin??structure.method,part.kind,part.axis,part.evidence,current);
  for(const [i,a] of (part.anchorCandidates??[]).entries()){
    if(!part.axis||JSON.stringify([a.root,a.tip])!==JSON.stringify([part.axis.root,part.axis.tip]))
      add('axis/'+i,'附着候选 '+(i+1),a.basis,part.kind,a,[a.basis],source);
  }
  for(const [id,label,record] of [['prior','颜色建议前',part.appearancePrior],['latest','最近推断',part.latestInference],['inference','确认前的推断',part.inference]]){
    if(record&&record.kind!==part.kind&&!options.some(c=>c.value.kind===record.kind))
      add(id,label,'inference',record.kind,part.axis,record.evidence,source);
  }
  if(part.axis&&fallback&&JSON.stringify([part.axis.root,part.axis.tip])!==JSON.stringify([fallback.root,fallback.tip]))
    add('bounds','范围纵轴（几何对照）','extent-hypothesis',part.kind,fallback,[fallback.basis],source);
  return options;
}

function relatedBindings(model,ids){
  const rig=model.rig,found=[],bones=new Set();
  function add(type,id,refs){
    const targets=refs.filter(x=>ids.has(x));
    if(targets.length)found.push({type,id,targets:[...new Set(targets)]});
    return targets.length>0;
  }
  for(const [type,list] of [['skin',rig.skins],['form',rig.forms],['curve',rig.curves],['strand',rig.strands],['meshLink',rig.meshLinks],['physics',rig.physics]]){
    for(const entry of list??[]){
      if(add(type,entry.id??entry.target,[entry.target])&&type==='skin')
        for(const row of [entry.weights,...entry.vertexWeights??[]])for(const b of Object.keys(row??{}))bones.add(b);
    }
  }
  for(const [type,list] of [['deformer',rig.deformers],['surface',rig.surfaces],['order',rig.orders]])
    for(const entry of list??[])add(type,entry.id,entry.targets??[]);
  for(const eye of rig.eyes??[])add('eye',eye.surface,[eye.aperture,...Object.values(eye.members??{}).flat()]);
  for(const rule of rig.occlusion??[])add('occlusion',rule.id??rule.subject,[rule.subject,rule.foreground,...rule.targets??[]]);
  if(rig.bone)add('bone',rig.bone.id,rig.bone.members);
  for(const id of bones)found.push({type:'skeleton',id,targets:[]});
  return found;
}

// Include groups above a visible fragment and children below a selected source group,
// without treating neighbouring objects in the same layer as members.
function relatedSource(root,targets){
  const ids=new Set();
  function visit(n,inside){
    if(!Array.isArray(n))return false;
    const id=n[1].id,selected=inside||targets.has(id);
    let hit=selected;
    for(const child of n.slice(2))if(visit(child,selected))hit=true;
    if(hit&&id)ids.add(id);
    return hit;
  }
  visit(root,false);return ids;
}

function reviewHistory(model,id){
  const rows=[];
  for(const [i,entry] of model.history.entries.entries()){
    for(const d of entry.deltas??[]){
      if(d.path?.[0]!=='structure'||d.path[1]!=='parts')continue;
      const parts=d.scope==='splice'?d.after:[d.after?.value];
      const p=parts?.find(p=>p?.id===id);
      if(p?.confirmation)rows.push({entry:i+1,applied:i<model.history.cursor,status:p.status,kind:p.kind,note:p.confirmation.note??''});
    }
  }
  return rows;
}

export function inspectStructure(model,partId){
  const s=model.structure,part=s?.parts.find(p=>p.id===partId);
  if(!part)throw Error('找不到待复核的结构部件 '+partId);
  const fingerprint=sourceFingerprint(model),ids=relatedSource(model.source.svg,new Set(part.targets));
  return structuredClone({id:part.id,status:part.status,kind:part.kind,owner:part.owner??null,targets:part.targets,
    bounds:part.bounds??null,visible:part.visible,completion:part.completion,candidates:candidates(part,s,fingerprint),
    relatedParts:s.parts.filter(p=>p.id!==part.id&&(p.owner===part.id||p.id===part.owner)).map(p=>p.id),
    connections:(s.connections??[]).filter(c=>c.part===part.id||c.owner===part.id),
    bindings:relatedBindings(model,ids),history:reviewHistory(model,part.id),fingerprint,revision:model.revision});
}

export function reviewCommands(model,partId,candidateId,{parameter='motion',control='rigid',bind=false,note=''}={}){
  const report=inspectStructure(model,partId),candidate=report.candidates.find(c=>c.id===candidateId);
  if(!candidate)throw Error('找不到结构对照项 '+candidateId);
  if(candidate.sourceState!=='current')throw Error('候选的源依据已变更或缺失，请重新分析或在当前原图上局部确认');
  const commands=[{op:'structure.confirm',id:partId,value:candidate.value,note}];
  if(bind)commands.push({op:'structure.bind',id:partId,parameter,control});
  return {op:'batch',expectRevision:report.revision,expectSourceFingerprint:report.fingerprint,commands};
}
