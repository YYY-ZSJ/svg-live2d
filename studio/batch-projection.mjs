import {mul} from './geometry.mjs';
import {indexTree} from './document-read.mjs';
import {resolveRest,sourceSpaces} from './binding-anchors.mjs';
import {bindProjection} from './projection-stack.mjs';

export function resolvedStrands({rig,source}){
  let index,spaces;
  return (rig.strands??[]).map(s=>s.anchors?
    resolveRest('strand',s,index??=indexTree(source.svg),spaces??=sourceSpaces(source.svg)):s);
}

export function batchProjection(model,records){
  const {rig}=model;
  if(!rig.bone&&!rig.surfaces?.length&&!rig.strands?.length)return;
  const hair=resolvedStrands(model),project=bindProjection(rig,hair);
  const owner=new Map();
  for(const surface of rig.surfaces??[])for(const id of surface.targets)owner.set(id,surface.id);
  const rotation=new Set(rig.bone?.members),bound=[];
  for(const r of records){
    const bone=rotation.has(r.id),plane=owner.get(r.id),strand=hair.findIndex(s=>s.target===r.id);
    if(bone||plane!==undefined||strand>=0)bound.push({r,bone,plane,strand});
  }
  function sample(pose,states){
    const motion=project(pose);
    for(const {r,bone,plane,strand} of bound){
      // Match the SVG wrapper order. Projection is in document coordinates,
      // strand bending is in the target's source space.
      let m=strand>=0?mul(r.root,motion.strands[strand]):r.root;
      if(plane!==undefined)m=mul(motion.local.get(plane),m);
      states.get(r).root=bone?mul(motion.bone,m):m;
    }
    return motion;
  }
  return {hair,sample};
}
