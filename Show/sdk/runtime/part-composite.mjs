import {element,wrap,transform} from './svg-dom.mjs';
import {sourceAppearanceRoot} from './vector-runtime-css.mjs';
import {needsFilter,opacityOf} from './part-blend.mjs';
import {partFilter} from './part-filter.mjs';

const paint=new Set(['g','path','use','image','svg','rect','circle','ellipse','polyline','polygon','line','text','a','switch']);
const matrix=m=>[m.a,m.b,m.c,m.d,m.e,m.f];
const group=(...nodes)=>{const g=element('g');g.append(...nodes);return g;};
const url=id=>'url(#'+id+')';

// The transparent holder supplies hit geometry. Its <use> carries the opacity
// actually applied to that part, including the animated composite parameter.
const references=new WeakMap();
export function compositeOpacity(node){
  return getComputedStyle(references.get(node)??node).opacity;
}

// Capture authored sibling scopes before modeling, materials or masks add their holders.
export function partScopes(svg,rules){
  if(!rules?.length)return;
  const byNode=new Map(rules.map(r=>[svg.getElementById(r.target),r]));
  const parents=new Map();
  for(const [node,rule] of byNode)if(needsFilter(rule)){
    const parent=node.parentElement;
    parents.set(parent,[...parent.children].filter(n=>paint.has(n.localName)));
  }
  return {byNode,parents};
}

function branch(parent,node){
  while(node?.parentElement!==parent){
    node=node?.parentElement;if(!node)throw Error('离屏部件已离开源图层');
  }
  return node;
}

function stack(svg,parent,nodes,byNode,fresh){
  const parts=new Map(),definitions=element('defs'),result=element('g',{'pointer-events':'none'});
  for(const node of nodes){
    const top=branch(parent,node);
    if(parts.has(top))throw Error('需要独立绘图分组才能混合 '+node.id);
    const holder=wrap(top);holder.id=fresh();sourceAppearanceRoot(svg,holder);
    const source=wrap(holder);source.setAttribute('opacity',0);
    const rule=byNode.get(node);
    const reference=element('use',{href:'#'+holder.id});
    references.set(source,reference);
    parts.set(source,{rule,reference});
  }
  parent.append(definitions,result);
  let previous=[],size;
  function build(order,width,height){
    size=width+'x'+height;previous=order;
    const bounds=element('clipPath',{id:fresh()});bounds.append(element('rect',{width,height}));
    definitions.replaceChildren(bounds);const clip=url(bounds.id);
    let canvas=group();
    for(const {reference,rule} of order){
      if(!rule||!needsFilter(rule)){
        if(rule)reference.style.mixBlendMode=rule.mode??'normal';
        canvas.append(reference);continue;
      }
      const filter=partFilter(fresh(),width,height,rule);
      definitions.append(filter);
      const front=group(reference);front.setAttribute('clip-path',clip);
      front.setAttribute('transform','translate('+width+' 0)');
      canvas.setAttribute('clip-path',clip);
      canvas=group(canvas,front);canvas.setAttribute('filter',url(filter.id));canvas=group(canvas);
    }
    result.replaceChildren(canvas);
  }
  return (pose,rect)=>{
    const width=Math.max(1,Math.ceil(rect.width)),height=Math.max(1,Math.ceil(rect.height));
    const order=[...parent.children].filter(el=>parts.has(el)).map(el=>parts.get(el));
    if(size!==width+'x'+height||order.some((part,i)=>part!==previous[i]))build(order,width,height);
    const m=new DOMMatrix().translate(-rect.x,-rect.y).multiply(parent.getScreenCTM()),back=m.inverse();
    if(!Number.isFinite(back.a))return;
    transform(result,matrix(back));
    for(const {reference,rule} of order){
      transform(reference,matrix(m));
      if(rule)reference.setAttribute('opacity',opacityOf(rule,pose));
    }
  };
}

// Other sibling groups continue to use the browser's native isolated blend operation.
export function mountComposites(svg,scopes,fresh){
  if(!scopes)return;
  const {byNode,parents}=scopes,special=new Set([...parents.values()].flat());
  const layers=[];
  for(const [node,rule] of byNode)if(!special.has(node)){
    const holder=wrap(node);holder.style.isolation='isolate';holder.style.mixBlendMode=rule.mode??'normal';
    layers.push({holder,rule});
  }
  const stacks=[...parents].map(([parent,nodes])=>stack(svg,parent,nodes,byNode,fresh));
  return pose=>{
    for(const {holder,rule} of layers)holder.setAttribute('opacity',opacityOf(rule,pose));
    if(stacks.length){
      const frame=svg.getBoundingClientRect();
      for(const draw of stacks)draw(pose,frame);
    }
  };
}
