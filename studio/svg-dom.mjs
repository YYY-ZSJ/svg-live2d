const NS = 'http://www.w3.org/2000/svg';
import {passiveSvgIssue} from './svg-support.mjs';
export function element(tag, attrs={}) {
  const el=document.createElementNS(NS,tag);
  for(const [key,value] of Object.entries(attrs)) el.setAttribute(key,value);
  return el;
}
export function wrap(target) {
  const g=element('g');
  target.before(g);g.append(target);
  return g;
}
export function transform(el,m) {
  if(m.every((v,i)=>Math.abs(v-[1,0,0,1,0,0][i])<1e-10)) el.removeAttribute('transform');
  else el.setAttribute('transform','matrix('+m.map(n=>+n.toFixed(8)).join(' ')+')');
}
// userSpaceOnUse percentages have no offset for an off-origin viewBox. Cover the visible SVG in the mask's local space.
export function fitMaskViewport(svg,space,elements) {
  const box=svg.viewBox.baseVal,toLocal=space.getScreenCTM().inverse().multiply(svg.getScreenCTM());
  const xs=[],ys=[];
  for(const x of [box.x,box.x+box.width])for(const y of [box.y,box.y+box.height]){
    const p=new DOMPoint(x,y).matrixTransform(toLocal);xs.push(p.x);ys.push(p.y);
  }
  if(![...xs,...ys].every(Number.isFinite))return;
  const x=Math.floor(Math.min(...xs))-1,y=Math.floor(Math.min(...ys))-1;
  const bounds={x,y,width:Math.ceil(Math.max(...xs))-x+1,height:Math.ceil(Math.max(...ys))-y+1};
  for(const [name,v] of Object.entries(bounds))for(const el of elements)if(el.getAttribute(name)!==String(v))el.setAttribute(name,v);
}
export function importDrawing(host, tree, view, resources, protectHierarchy=false) {
  const xml=svgXml(tree), parsed=new DOMParser().parseFromString(xml,'image/svg+xml');
  if(parsed.querySelector('parsererror')) throw Error('工程 SVG 无法解析');
  const svg=document.importNode(parsed.documentElement,true);
  for(const el of [svg,...svg.querySelectorAll('*')]) {
    const why=passiveSvgIssue(el.localName,Object.fromEntries([...el.attributes].map(a=>[a.name,a.value])));
    if(why)throw Error('需要静态 SVG 资产：'+(el.id||el.tagName)+' · '+why);
  }
  materializeResources(svg,resources);
  svg.setAttribute('viewBox',view.join(' '));svg.setAttribute('width','100%');svg.setAttribute('height','100%');
  host.replaceChildren(svg);
  if(protectHierarchy)bindSourceSelectors(parsed.documentElement,svg);
  return svg;
}
import {svgXml} from './model.mjs';
import {materializeResources} from './release-resources.mjs';
import {bindSourceSelectors} from './vector-runtime-css.mjs';
