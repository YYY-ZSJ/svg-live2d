import {setValue} from './change-data.mjs';
import {sourceFingerprint} from './source-identity.mjs';
import {paintConflict,witnessKinds} from './paint-witness.mjs';

export function currentPaintSeeds(match,lookup,fingerprint,marks){
  return [match.seed,...(match.colorSeed?[match.colorSeed]:[])].every(id=>{
    const seed=lookup(id);
    return seed?.status==='confirmed'&&seed.kind===match.kind&&seed.confirmation?.sourceFingerprint===fingerprint&&!paintConflict(marks,seed);
  });
}

// A suggestion changes only the recorded observation for the selected part.
export function applyPaintSuggestions(model,{value,parts}){
  const current=model.structure,report=value?.localAppearanceReview,fingerprint=sourceFingerprint(model);
  if(!current||!report||value.sourceRevision!==model.revision||value.sourceHash!==model.source.sha256||
    [current.sourceFingerprint,value.sourceFingerprint,report.sourceFingerprint].some(fp=>fp!==fingerprint))
    throw Error('归属建议与工程或源画版本不同，请重新预览');
  if(!Array.isArray(parts)||!parts.length||new Set(parts).size!==parts.length)throw Error('请选择不重复的待复核绘片');
  const indices=new Map(current.parts.map((p,i)=>[p.id,i]));
  const marks=witnessKinds(current.paintWitnesses,fingerprint,model.source.svg);
  const proposals=new Map(value.parts.map(p=>[p.id,p]));
  return parts.map(id=>{
    const i=indices.get(id),p=current.parts[i],proposal=proposals.get(id),match=proposal?.appearanceSuggestion;
    if(!p||['confirmed','rejected'].includes(p.status)||!match||proposal.status!=='candidate'||proposal.kind!==match.kind||
      proposal.targets.length!==p.targets.length||!proposal.targets.every((target,i)=>target===p.targets[i]))
      throw Error('该绘片没有可采用的当前建议 '+id);
    if(paintConflict(marks,p,match.kind)||!currentPaintSeeds(match,key=>current.parts[indices.get(key)],fingerprint,marks)||!report.seeds.includes(match.seed))
      throw Error('建议引用的确认部件已经改变 '+id);
    if(!Number.isFinite(proposal.confidence)||proposal.confidence<0||proposal.confidence>1||
      !Array.isArray(proposal.evidence)||!proposal.evidence.every(item=>typeof item==='string'))
      throw Error('绘片建议的相似度或依据无效 '+id);
    const prior=p.appearancePrior??Object.fromEntries(['kind','status','confidence','evidence'].map(key=>[key,p[key]]));
    return setValue(model,['structure','parts',i],{...p,kind:proposal.kind,status:'candidate',confidence:proposal.confidence,
      evidence:proposal.evidence,appearancePrior:prior,appearanceSuggestion:{...match,method:report.method}});
  });
}
