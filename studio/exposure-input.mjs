import {digestText} from './resource-digest.mjs';

export function exposureInput(model) {
  return {source:model.source,rig:model.rig,animation:model.animation,view:model.view,pose:model.pose,resources:model.resources,revision:model.revision};
}
export function exposureFingerprint(model) {
  const data=exposureInput(model);
  data.resources=Object.entries(data.resources??{}).map(([uri,r])=>[uri,r.mime,r.sha256]);
  return digestText(JSON.stringify(data));
}
