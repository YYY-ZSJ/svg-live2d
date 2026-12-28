const NS = 'http://www.w3.org/2000/svg';
const length=/^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?(?:px)?$/i;
export function userLength(value){
  const text=String(value).trim();
  return length.test(text)?parseFloat(text):NaN;
}
// SVG percentages in user space need a viewport, not the referencing path's bbox.
export function paintLength(text,relative){
  if(/\s/.test(text))return NaN;
  if(!relative)return userLength(text);
  const percent=text.endsWith('%');
  const value=percent?text.slice(0,-1):text;
  if(/px$/i.test(value))return NaN;
  return userLength(value)/(percent?100:1);
}

export function paintChain(svg,first) {
  const chain=[],seen=new Set();let el=first;
  while(el){
    if(seen.has(el))throw Error('材质引用成环');seen.add(el);chain.push(el);
    const href=el.getAttribute('href')??el.getAttribute('xlink:href');el=href?.startsWith('#')?svg.getElementById(href.slice(1)):null;
  }
  return chain;
}

// A nearer gradientTransform replaces the whole template list. Do not use
// consolidate() here: it would modify the author's SVGTransformList.
export function gradientMatrix(chain){
  const list=chain.find(el=>el.hasAttribute('gradientTransform'))?.gradientTransform.baseVal;
  let matrix=unit;
  if(list)for(let i=0;i<list.numberOfItems;i++){
    const m=list.getItem(i).matrix;
    matrix=mul(matrix,[m.a,m.b,m.c,m.d,m.e,m.f]);
  }
  return matrix;
}

// A missing ellipse radius inherits the other one. An explicit zero stays zero.
export function ovalRadii(tag,a){
  const rx=userLength(tag==='circle'?a.r??0:a.rx??a.ry??0);
  const ry=tag==='circle'||a.ry==null?rx:userLength(a.ry);
  if(!Number.isFinite(rx)||!Number.isFinite(ry))throw Error(tag+' 的半径仅可使用用户单位或 px');
  return [rx,ry];
}
export function passiveSvgIssue(tag,attrs){
  if(['script','foreignobject','iframe'].includes(tag.toLowerCase()))return '含主动或嵌入内容 '+tag;
  for(const [k,v] of Object.entries(attrs)){
    if(/^on/i.test(k))return '含事件属性 '+k;
    if(k.split(':').at(-1)==='href'&&/^\s*javascript:/i.test(v))return '含主动链接 '+k;
  }
  return null;
}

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
// With preserveAspectRatio="meet" the SVG viewport can expose artwork past
// either side of its viewBox. Inverse masks must cover those margins as well.
export function viewportCorners(svg,padding=0){
  const {x,y,width,height}=svg.viewBox.baseVal;
  const xs=[x,x+width],ys=[y,y+height];
  const inverse=svg.getCTM()?.inverse(),w=svg.clientWidth,h=svg.clientHeight;
  if(w&&h&&Number.isFinite(inverse?.a)){
    for(const u of [0,w])for(const v of [0,h]){
      const point=new DOMPoint(u,v).matrixTransform(inverse);
      xs.push(point.x);ys.push(point.y);
    }
  }
  const l=Math.min(...xs)-padding,r=Math.max(...xs)+padding;
  const t=Math.min(...ys)-padding,b=Math.max(...ys)+padding;
  return [[l,t],[r,t],[r,b],[l,b]];
}

export function fitMaskViewport(svg,space,elements) {
  const toLocal=space.getScreenCTM().inverse().multiply(svg.getScreenCTM());
  const xs=[],ys=[];
  for(const [x,y] of viewportCorners(svg)){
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
import {mul,unit} from './geometry.mjs';
import {svgXml} from './document-read.mjs';
import {materializeResources} from './release-resources.mjs';
import {bindSourceSelectors} from './vector-runtime-css.mjs';
