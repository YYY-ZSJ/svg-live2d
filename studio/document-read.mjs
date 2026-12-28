import {parameterValue} from './parameter-cycle.mjs';
// The SVG tree is authoritative. Runtime matrices, clipping windows and playback clocks are derived.
export function walk(tree, fn) {
  if (typeof tree === 'string') return;
  fn(tree);
  for (const child of tree.slice(2)) walk(child, fn);
}
export function indexTree(tree) {
  const index = new Map();
  walk(tree, n => {
    const id = n[1].id;
    if (!id) return;
    if (index.has(id)) throw Error('SVG ID 重复 ' + id);
    index.set(id, n);
  });
  return index;
}
const escapeXml = v => String(v).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
export function svgXml(node) {
  if (typeof node === 'string') return escapeXml(node);
  const [tag, attrs, ...children] = node;
  const fields = Object.entries(attrs).map(([k,v]) => {
    const value=escapeXml(v).replace(/[\t\n\r]/g,c=>'&#'+c.charCodeAt(0)+';');
    return ' ' + k + '="' + value + '"';
  }).join('');
  return '<' + tag + fields + '>' + children.map(svgXml).join('') + '</' + tag + '>';
}
const finite = value => typeof value === 'number' && Number.isFinite(value);
export function checkedPose(rig, values) {
  const out = {};
  for (const [name, value] of Object.entries(values)) {
    const p = rig.parameters[name];
    if (!Object.hasOwn(rig.parameters,name) || !finite(value) || !p.repeat&&(value < p.min || value > p.max)) throw Error('参数超出范围 ' + name);
    out[name] = p.repeat?parameterValue(p,value):value;
  }
  return out;
}
