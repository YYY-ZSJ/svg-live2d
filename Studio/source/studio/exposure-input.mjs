import {digestText} from './resource-digest.mjs';
import {nodePath} from './change-data.mjs';

export function exposureInput(model) {
  return {source:model.source,rig:model.rig,animation:model.animation,view:model.view,pose:model.pose,resources:model.resources,revision:model.revision};
}
export function exposureFingerprint(model) {
  const data=exposureInput(model);
  data.resources=Object.entries(data.resources??{}).map(([uri,r])=>[uri,r.mime,r.sha256]);
  return digestText(JSON.stringify(data));
}

// Check only authored reuse. A renderer may project one logical drawing into more than one order or triangle.
export function reusedExposureMaterial(tree,rule) {
  const owners=new Set(),uses=new Set();
  function visit(node) {
    if(!Array.isArray(node))return false;
    const [tag,attrs,...children]=node;
    if(tag==='use')uses.add(attrs.href??attrs['xlink:href']);
    let contains=attrs.id===rule.material||Boolean(rule.outline&&attrs.id===rule.outline);
    for(const child of children)if(visit(child))contains=true;
    if(contains&&attrs.id)owners.add('#'+attrs.id);
    return contains;
  }
  visit(tree);return [...uses].some(id=>owners.has(id));
}

export function contactOrderRules(model,index,rule) {
  const rules=model.rig.crossings??[],matching=new Set();
  if(!rules.length)return matching;
  const targets=[nodePath(model,rule.front),nodePath(model,rule.back)];
  const prefix=(a,b)=>a.length<=b.length&&a.every((key,i)=>key===b[i]);
  for(const r of rules){
    const parent=nodePath(model,r.parent),children=index.get(r.parent);
    const childIndex=id=>children.findIndex((node,i)=>i>=2&&Array.isArray(node)&&node[1].id===id);
    const lo=childIndex(r.lower),hi=childIndex(r.upper);
    if(targets.some(t=>prefix(t,parent)||(prefix(parent,t)&&t[parent.length]>=lo&&t[parent.length]<=hi)))matching.add(r.id);
  }
  return matching;
}
