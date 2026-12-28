import {clipTargets} from './drawing-order.mjs';
import {sourceFingerprint} from './source-identity.mjs';
import {currentPaintSeeds} from './paint-suggestions.mjs';
import {paintConflict,witnessKinds} from './paint-witness.mjs';
import {boundsAxis} from './structure-commands.mjs';

export function partCandidates(part,structure,fingerprint,marks){
  const options=[],fallback=boundsAxis(part.bounds);
  const shape=(kind,owner,axis)=>JSON.stringify([kind,owner??null,axis?.root,axis?.tip]);
  function add(id,label,origin,kind,axis,evidence,fp,owner=part.owner){
    const value={kind,owner:owner??null,axis:axis??null};
    options.push({id,label,origin,value,displayAxis:axis??fallback,evidence:evidence??[],sourceState:!fp?'unrecorded':fp===fingerprint?'current':'stale'});
  }
  const source=structure.sourceFingerprint,match=part.status==='candidate'?part.appearanceSuggestion:null;
  const current=part.confirmation?part.confirmation.sourceFingerprint:source;
  const origin=part.confirmation?(part.confirmation.source??'local-review'):match?'review-guided/'+match.seed:part.origin??structure.method;
  add('current','当前记录',origin,part.kind,part.axis,part.evidence,current);
  if(match&&!currentPaintSeeds(match,id=>structure.parts.find(p=>p.id===id),fingerprint,marks))options[0].sourceState='stale';
  if(part.status==='candidate'&&paintConflict(marks,part))options[0].sourceState='conflicting-visible-points';
  for(const [i,a] of (part.anchorCandidates??[]).entries()){
    if(!part.axis||JSON.stringify([a.root,a.tip])!==JSON.stringify([part.axis.root,part.axis.tip]))
      add('axis/'+i,'附着候选 '+(i+1),a.basis,part.kind,a,[a.basis],source);
  }
  for(const [id,label,record] of [['prior','局部复核前',part.appearancePrior],['latest','最近推断',part.latestInference],['inference','确认前的推断',part.inference]]){
    if(!record)continue;
    const a=Object.hasOwn(record,'axis')?record.axis:part.axis,o=Object.hasOwn(record,'owner')?record.owner:part.owner;
    if(!options.some(c=>shape(c.value.kind,c.value.owner,c.value.axis)===shape(record.kind,o,a)))
      add(id,label,'inference',record.kind,a,record.evidence,record.sourceFingerprint??source,o);
  }
  if(part.axis&&fallback&&JSON.stringify([part.axis.root,part.axis.tip])!==JSON.stringify([fallback.root,fallback.tip]))
    add('bounds','范围纵轴（几何对照）','extent-hypothesis',part.kind,fallback,[fallback.basis],source);
  return options;
}

export function relatedBindings(model,ids){
  const rig=model.rig,found=[],bones=new Set();
  function add(type,id,refs){
    const targets=refs.filter(x=>ids.has(x));
    if(targets.length)found.push({type,id,targets:[...new Set(targets)]});
    return targets.length>0;
  }
  for(const [type,list] of [['skin',rig.skins],['form',rig.forms],['curve',rig.curves],['meshLink',rig.meshLinks],['physics',rig.physics]]){
    for(const entry of list??[]){
      if(add(type,entry.id??entry.target,[entry.target])&&type==='skin')
        for(const row of [entry.weights,...entry.vertexWeights??[]])for(const b of Object.keys(row??{}))bones.add(b);
    }
  }
  for(const [type,list] of [['deformer',rig.deformers],['surface',rig.surfaces],['order',rig.orders]])
    for(const entry of list??[])add(type,entry.id,entry.targets??[]);
  for(const eye of rig.eyes??[])add('eye',eye.surface,[eye.aperture,...Object.values(eye.members??{}).flat(),...eye.anchors?.ids??[]]);
  for(const s of rig.strands??[])add('strand',s.target,[s.target,...s.anchors?.ids??[]]);
  for(const g of rig.gazes??[])add('gaze',g.surface,rig.eyes.find(e=>e.surface===g.surface)?.members.iris??[]);
  for(const rule of rig.occlusion??[])add('occlusion',rule.id??rule.subject,[rule.subject,rule.foreground]);
  for(const rule of rig.crossings??[])add('crossing',rule.id,[rule.lower,rule.upper]);
  for(const slot of rig.slots??[])add('slot',slot.id,Object.values(slot.choices));
  for(const a of rig.attachments??[])if(a.kind==='clip')add('attachment',a.id,[...clipTargets(rig,a),a.resource]);
  for(const c of rig.constraints??[])if(c.type==='path')add('path',c.id,[c.path]);
  for(const r of rig.inkBindings??[])add('ink',r.id,[r.target,r.owner,r.piece,r.stencil]);
  for(const owner of [rig,model.animation,...model.animation.clips??[]])
    for(const m of owner.materials??[])add('material',m.id,[m.target]);
  if(rig.bone)add('bone',rig.bone.id,rig.bone.members);
  for(const id of bones)found.push({type:'skeleton',id,targets:[]});
  return found;
}

export function surfaceBindings(rig){
  const materials=new Map();
  for(const c of rig.curves??[])materials.set(c.target,{kind:'curve',id:c.id});
  for(const s of rig.skins??[])if(s.mesh)materials.set(s.target,{kind:'skin',id:s.id});
  for(const l of rig.meshLinks??[])materials.set(l.target,{kind:l.sourceKind??'skin',id:l.source,link:l.id});
  return materials;
}

// Include groups above a visible fragment and children below a selected source group,
// without treating neighbouring objects in the same layer as members.
function relatedSource(root,targets,rig){
  const ids=new Set(),fragments=[],line=[],materials=surfaceBindings(rig);
  function visit(n,inside,parent,position,ancestorMaterial){
    const id=n[1].id,selected=inside||targets.has(id);
    const binding=materials.get(id),material=binding?{...binding,sourceTarget:id}:ancestorMaterial;
    if(id)line.push(id);
    if(targets.has(id)){
      const control=material?.kind==='curve'?rig.curves.find(c=>c.id===material.id):null;
      const crossing=(rig.crossings??[]).filter(c=>line.includes(c.lower)||line.includes(c.upper)).map(c=>c.id);
      fragments.push({target:id,sourceParent:parent??null,sourceElementIndex:position,material,
        curveParent:control?.parent??null,localOrders:crossing});
    }
    let hit=selected,count=0;
    for(const child of n.slice(2))if(Array.isArray(child)&&visit(child,selected,id??parent,count++,material))hit=true;
    if(id){line.pop();if(hit)ids.add(id);}
    return hit;
  }
  visit(root,false,null,0,null);return {ids,fragments};
}

function reviewHistory(model,id){
  const rows=[];
  for(const [i,entry] of model.history.entries.entries()){
    for(const d of entry.deltas??[]){
      if(d.path?.[0]!=='structure'||d.path.length>1&&d.path[1]!=='parts')continue;
      const record=v=>d.path.length===1?v.value?.parts?.find(p=>p.id===id):d.scope==='splice'?v.find(p=>p.id===id):v.value;
      const p=record(d.after);
      if(p?.id!==id||JSON.stringify(p.confirmation)===JSON.stringify(record(d.before)?.confirmation))continue;
      if(p?.confirmation)rows.push({entry:i+1,applied:i<model.history.cursor,status:p.status,kind:p.kind,
        source:p.confirmation.source??'local-review',note:p.confirmation.note??''});
    }
  }
  return rows;
}

export function inspectStructure(model,partId){
  const s=model.structure,part=s?.parts.find(p=>p.id===partId);
  if(!part)throw Error('找不到待复核的结构部件 '+partId);
  const fingerprint=sourceFingerprint(model),{ids,fragments}=relatedSource(model.source.svg,new Set(part.targets),model.rig);
  const marks=witnessKinds(s.paintWitnesses,fingerprint,model.source.svg);
  return structuredClone({id:part.id,status:part.status,kind:part.kind,owner:part.owner??null,targets:part.targets,fragments,
    bounds:part.bounds??null,visible:part.visible,completion:part.completion,candidates:partCandidates(part,s,fingerprint,marks),
    ...(s.paintWitnesses?.length?{paintWitnesses:s.paintWitnesses.filter(r=>ids.has(r.target))}:{}),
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
