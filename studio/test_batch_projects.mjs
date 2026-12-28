import {readFileSync} from 'node:fs';
import {documentSession} from './model.mjs';

const read=path=>JSON.parse(readFileSync(new URL('./examples/'+path,import.meta.url),'utf8'));

export function flower(){
  return read('exposure-evidence/cloth/sobek-flower/localized-span/left-sleeve/left-sleeve.svgrig.json');
}

export function shade(){
  const root='continuation-evidence/authored-outline/';
  const project=documentSession(read(root+'replay/julio/after.svgrig.json'));
  project.dispatch(read(root+'compound/surface/apply.json'));
  return project.model;
}
