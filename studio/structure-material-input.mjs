import {digestText} from './resource-digest.mjs';
import {sourceFingerprint} from './source-identity.mjs';
import {currentPaintSeeds} from './paint-suggestions.mjs';
import {surfaceKinds,witnessKinds} from './paint-witness.mjs';
export {surfaceKinds};

export const materialBasis='svg-rest-material-removal';
export const depthBasis='visible-border-depth-and-source-rank';
export function orderField(basis='svg-rest-paint-removal'){
  if(basis==='svg-rest-paint-removal')return 'nativeOrders';
  if(basis===materialBasis)return 'materialOrders';
  if(basis===depthBasis)return 'borderDepth';
  throw Error('未知的原图遮挡依据');
}
const shapes=new Set(['path','rect','circle','ellipse','line','polyline','polygon','use','image','text']);
const definitions=new Set(['defs','symbol','mask','clipPath','pattern','marker']);

// Only visible source targets participate. Completion geometry has no independent visible label.
export function materialInput(model){
  const source=sourceFingerprint(model),structure=model.structure,assigned=new Map(),owners=[];
  const witnesses=witnessKinds(structure?.paintWitnesses,source,model.source.svg);
  const byId=new Map((structure?.parts??[]).map(p=>[p.id,p]));
  for(const part of byId.values()){
    if(!['candidate','confirmed','rejected'].includes(part.status))continue;
    const kind=part.kind==='strand'?'hair':part.kind;
    if(!surfaceKinds.includes(kind)&&part.status==='candidate')continue;
    const reviewed=part.status!=='candidate';
    const match=part.appearanceSuggestion;
    if(!reviewed&&match&&!currentPaintSeeds(match,id=>byId.get(id),source,witnesses))continue;
    const basis=reviewed?'local-confirmation':match?'review-guided/'+(match.method??structure.localAppearanceReview?.method??'paint')+'/'+match.seed:structure.method??'svg-source-hints';
    const ref=reviewed&&Object.hasOwn(part.confirmation??{},'sourceFingerprint')?part.confirmation.sourceFingerprint:structure.sourceFingerprint;
    if(ref!==source)continue;
    for(const target of part.visible?.targets??[]){
      if(!assigned.has(target))assigned.set(target,[]);
      assigned.get(target).push({kind:part.status==='rejected'?'unknown':kind,basis});
    }
  }
  function visit(node,parent){
    if(!Array.isArray(node)||definitions.has(node[0]))return;
    const id=node[1].id;
    const local=assigned.get(id)??parent;
    if(shapes.has(node[0])&&id&&local?.length){
      const confirmed=local.filter(r=>r.basis==='local-confirmation'),claims=confirmed.length?confirmed:local;
      const kinds=new Set(claims.map(r=>r.kind));
      for(const kind of witnesses.get(id)??[])kinds.add(kind);
      if(kinds.size===1&&surfaceKinds.includes(claims[0].kind))owners.push([id,claims[0].kind,claims[0].basis]);
    }
    for(const child of node.slice(2))visit(child,local);
  }
  visit(model.source.svg,null);
  return {sourceFingerprint:source,sourceRevision:model.revision,owners,materialFingerprint:digestText(JSON.stringify(owners))};
}
