import {captureLegacyAnchors} from './rig-commands.mjs';
import {resolveRest,sourceSpaces} from './binding-anchors.mjs';
import {bindingId} from './rig-check.mjs';

// Preserve the current resolved rest pose, including earlier point edits, before replacing old indices.
export function topologyRebinds(model,index,id){
  const captures=captureLegacyAnchors(model,index,{op:'attr',id,name:'d'}),commands=[];
  let spaces;
  for(const [kind,field] of [['eye','eyes'],['strand','strands']]){
    model.rig[field].forEach((record,i)=>{
      const anchors=record.anchors??captures.find(d=>d.path[1]===field&&d.path[2]===i)?.after.value;
      if(!anchors)return;
      const used=kind==='eye'?[...anchors.upper,...anchors.closed.flat(2)]:[anchors.root,anchors.tip];
      if(!used.some(k=>k.id===id))return;
      const resolved=resolveRest(kind,{...record,anchors},index,spaces??=sourceSpaces(model.source.svg));
      const keys=kind==='eye'?['restUpper','closedAnchors']:['root','tip'];
      const rest=Object.fromEntries(keys.map(k=>[k,resolved[k]]));
      commands.push({op:'binding.rebind',kind,id:bindingId(kind,record),sourceIds:anchors.ids,rest});
    });
  }
  return commands;
}
