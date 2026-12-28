import {element} from './svg-dom.mjs';
import {rasterScene,sampleRgba,relativeSpace} from './exposure-render.mjs';

// Inspect only layers whose first sample reached the edge. getBBox omits caps and joins.
export function strokePadding(svg,nodes){
  let pad=0;
  for(const root of nodes){
    for(let p=root.parentElement;p;p=p.parentElement){
      if(getComputedStyle(p).filter!=='none')return 0;
      if(p===svg)break;
    }
    for(const node of [root,...root.querySelectorAll('*')]){
      const css=getComputedStyle(node);
      if(css.filter!=='none'||css.vectorEffect!=='none')return 0;
      if(['g','a','title','desc'].includes(node.localName))continue;
      if(!(node instanceof SVGGeometryElement)||css.markerStart!=='none'||css.markerMid!=='none'||css.markerEnd!=='none')return 0;
      if(css.stroke==='none')continue;
      const {strokeWidth,strokeLinejoin:join,strokeLinecap:cap}=css;
      if(!strokeWidth.endsWith('px')||!['miter','round','bevel'].includes(join))return 0;
      const limit=join==='miter'?Number(css.strokeMiterlimit):1;
      const radius=parseFloat(strokeWidth)/2*Math.max(limit,cap==='square'?Math.SQRT2:1);
      const [a,b,c,d]=relativeSpace(root,node);
      // Project the stroke disk onto both axes in the bounding box's local space.
      pad=Math.max(pad,radius*Math.hypot(a,c),radius*Math.hypot(b,d));
    }
  }
  return Number.isFinite(pad)?pad:0;
}

// With no selectors or external references, only the ancestry and reachable paint servers
// participate in a layer. Keep the general isolation path for all other SVGs.
export function layerSampler(svg){
  const fallback=(back,grid,nodes,clear=false)=>sampleRgba(svg,back,grid,nodes,[],clear);
  if(svg.querySelector('style,textPath,svg,defs defs,filter feImage'))return fallback;
  if([...svg.querySelectorAll('defs')].some(n=>n.parentNode!==svg))return fallback;
  const definitions=new Map(),links=new WeakMap();
  for(const defs of svg.querySelectorAll('defs'))for(const node of defs.children){
    for(const part of [node,...node.querySelectorAll('[id]')])if(part.id)definitions.set(part.id,node);
  }
  function refs(node){
    if(links.has(node))return links.get(node);
    const ids=[];
    for(const {value,localName} of node.attributes){
      if(localName==='href'&&value.startsWith('#'))ids.push(value.slice(1));
      for(const [,id] of value.matchAll(/url\(\s*["']?#([^"')]+)["']?\s*\)/gi))ids.push(id);
    }
    links.set(node,ids);return ids;
  }
  return (back,grid,nodes,clear=false)=>{
    const parent=nodes[0].parentElement;
    if(nodes.some(n=>n.parentElement!==parent))return fallback(back,grid,nodes,clear);
    const ancestors=[];
    for(let p=parent;p&&p!==svg;p=p.parentElement)ancestors.unshift(p);
    const needed=new Set(),queue=[svg,...ancestors,...nodes.flatMap(n=>[n,...n.querySelectorAll('*')])];
    for(const n of queue)for(const id of refs(n)){
      const resource=definitions.get(id);
      if(!resource)return fallback(back,grid,nodes,clear);
      if(needed.has(resource))continue;
      needed.add(resource);queue.push(resource,...resource.querySelectorAll('*'));
    }
    const scene=svg.cloneNode(false),defs=element('defs');
    for(const n of needed)defs.append(n.cloneNode(true));
    scene.append(defs);
    function clone(n,deep){
      const copy=n.cloneNode(deep);
      if(clear)for(const el of [copy,...copy.querySelectorAll('*')]){
        el.style.setProperty('clip-path','none','important');el.style.setProperty('mask','none','important');
      }
      return copy;
    }
    let container=scene;
    for(const n of ancestors){
      const next=clone(n,false);container.append(next);container=next;
    }
    for(const n of nodes)container.append(clone(n,true));
    return rasterScene(scene,svg,back,grid);
  };
}
