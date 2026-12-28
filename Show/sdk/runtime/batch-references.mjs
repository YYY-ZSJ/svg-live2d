import {element} from './svg-dom.mjs';
import {relativeSpace} from './exposure-render.mjs';
import {mul,at} from './geometry.mjs';

// Limit the expanded fan-out before allocating four vertices for every stamp.
const maxStamps=65536;

function unsupported(node){
  throw Error('动态引用需要 SVG '+node.id);
}

// Only transforms and group opacity can be pushed through a premultiplied
// texture. Per-paint fill opacity is equivalent for one unstroked primitive.
function checkStyle(node){
  const style=getComputedStyle(node);
  if(style.filter!=='none'||style.maskImage!=='none'||style.clipPath!=='none'||
     style.display==='none'||style.visibility!=='visible'||style.mixBlendMode!=='normal'||
     style.stroke!=='none'||style.fill!=='rgb(0, 0, 0)'||node.hasAttribute('color'))unsupported(node);
  return style;
}

function placement(svg,use){
  const basis=relativeSpace(svg,use),x=use.x.baseVal.value,y=use.y.baseVal.value;
  return x||y?mul(basis,[1,0,0,1,x,y]):basis;
}

function canFade(node){
  const primitives='circle,rect,ellipse,path,line,polygon,polyline,image,text,use';
  const paints=node.matches(primitives)?[node]:node.querySelectorAll(primitives);
  return paints.length===1&&!node.hasAttribute('fill-opacity')&&!node.hasAttribute('style')&&!node.matches('image,text,use')&&!node.querySelector('[fill-opacity],[style]')&&
    getComputedStyle(paints[0]).stroke==='none';
}

function brushFor(svg,record,targets,colors){
  const node=record?.node;
  if(!node||node.closest('mask,pattern,clipPath,symbol')||node.parentElement?.localName!=='defs'||node.parentElement.parentElement!==svg||
    record.skin?.mesh||record.parent||colors.has(node.id)||svg.querySelector('style')||
    node.localName==='use'||node.querySelector('use')||[...node.querySelectorAll('[id]')].some(n=>targets.has(n.id)))unsupported(node??svg);
  return {record,fade:canFade(node)};
}

// Match direct instances and groups of repeated stamps. Keep their original
// place in the paint tree, including the two sides of a moving mask.
export function referenceRuns(svg,plan,targets,colors){
  const nodes=new Map(),uses=new Map(),records=new Map(plan.records.map(r=>[r.id,r]));
  for(const use of svg.querySelectorAll('use')){
    const id=use.href.baseVal.slice(1);
    if(!uses.has(id))uses.set(id,[]);
    uses.get(id).push(use);
  }
  let count=0;
  function register(use,brush,copies){
    count+=copies?.length??1;
    if(count>maxStamps)throw Error('动态引用实例过多，请简化嵌套引用或使用 SVG');
    if(use.id&&uses.has(use.id)||use.closest('defs,clipPath,mask,pattern,symbol')||nodes.has(use)||colors.has(use.id))unsupported(use);
    const style=checkStyle(use),fill=Number(style.fillOpacity),opacity=Number(style.opacity);
    if(fill!==1&&!brush.fade||copies&&(opacity!==1||fill!==1))unsupported(use);
    const basis=placement(svg,use);
    const placements=copies?copies.map(c=>({matrix:mul(basis,c.matrix),alpha:c.alpha})):
      [{matrix:basis,alpha:opacity*fill}];
    nodes.set(use,{brush:brush.record,placements});
  }
  const visited=new Set();
  for(const id of targets){
    if(!uses.has(id))continue;
    const brush=brushFor(svg,records.get(id),targets,colors);
    for(const use of uses.get(id)){
      if(!use.closest('defs')){register(use,brush);continue;}
      const group=use.parentElement;
      if(visited.has(group))continue;
      if(group.localName!=='g'||group.parentElement?.localName!=='defs'||!uses.has(group.id)||
        targets.has(group.id)||Number(checkStyle(group).opacity)!==1)unsupported(use);
      visited.add(group);
      const copies=Array.from(group.children,child=>{
        if(child.localName!=='use'||child.href.baseVal!=='#'+id||targets.has(child.id))unsupported(child);
        const style=checkStyle(child);
        const fill=Number(style.fillOpacity);
        if(fill!==1&&!brush.fade)unsupported(child);
        return {matrix:placement(svg,child),alpha:fill*Number(style.opacity)};
      });
      for(const instance of uses.get(group.id))register(instance,brush,copies);
    }
  }
  return nodes;
}

export async function sampleBrush(svg,layer,brushes,raster){
  const {brush}=layer.stamps;
  if(brushes.has(brush)){layer.shared=brushes.get(brush);return;}
  brushes.set(brush,layer);
  const proxy=element('use',{href:'#'+brush.id});
  svg.append(proxy);
  try{Object.assign(layer,await raster({target:brush.node,nodes:[proxy]}));}
  finally{proxy.remove();}
}

export function stampGeometry(layer){
  const {shared,stamps}=layer;
  if(shared){
    for(const k of ['origin','width','height','region','page'])layer[k]=shared[k];
    layer.uv=shared.uv?.slice(0,4);layer.positions=shared.positions?.slice(0,4);
  }
  if(!layer.uv)return;
  const {positions,uv}=layer;
  const copies=stamps.placements;
  layer.positions=copies.flatMap(()=>positions);
  layer.uv=copies.flatMap(()=>uv);
  layer.indices=copies.flatMap((_,i)=>[0,1,2,0,2,3].map(j=>i*4+j));
}

// Each actor owns its varying coordinates. Transform the four source corners
// once before placing the individual impressions in authored order.
export function bindStamps(layer){
  const corners=layer.positions.slice(0,4);
  return matrix=>corners.map(p=>at(matrix,p));
}
