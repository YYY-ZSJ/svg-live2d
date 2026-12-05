import {digestText} from './resource-digest.mjs';
export function sourceFingerprint(model){
  const assets=Object.entries(model.resources??{}).map(([uri,r])=>[uri,r.sha256,r.mime.toLowerCase()]).sort(([a],[b])=>a<b?-1:a>b?1:0);
  return digestText(JSON.stringify([model.source.svg,model.view,assets]));
}
