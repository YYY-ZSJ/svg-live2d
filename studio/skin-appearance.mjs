import {element} from './svg-dom.mjs';
import {standaloneSourceContours} from './path-subpaths.mjs';
import {sourceAppearanceRoot} from './vector-runtime-css.mjs';

// A compound path and its separate islands can take different antialiasing paths in
// the browser. Use the same individual outlines for both, without splitting the artwork.
export function disjointFill(node,defs,fresh){
  const d=node.localName==='path'&&node.getAttribute('d');
  if(!d||!/[Mm].*[Mm]/s.test(d)||node.childElementCount||node.ownerSVGElement.querySelector('style'))return;
  const css=getComputedStyle(node);
  if(css.stroke!=='none'||/url\(|context-/i.test(css.fill)||css.mixBlendMode!=='normal'||node.style.getPropertyValue('d'))return;
  if(['clipPath','maskImage','filter','markerStart','markerMid','markerEnd'].some(name=>css[name]!=='none'))return;
  const group=element('g');
  let contours;
  try{contours=standaloneSourceContours(d);}catch{return;}
  for(const part of contours)group.append(element('path',{d:part}));
  defs.append(group);
  const intersects=(a,b)=>a.x<=b.x+b.width&&b.x<=a.x+a.width&&a.y<=b.y+b.height&&b.y<=a.y+a.height;
  const boxes=[];
  for(const child of group.children){
    const b=child.getBBox();
    if(!b.width||!b.height||boxes.some(a=>intersects(a,b))){
      group.remove();return;
    }
    boxes.push(b);
  }
  group.id=fresh();
  for(const attr of node.attributes)if(!['id','d'].includes(attr.name))group.setAttribute(attr.name,attr.value);
  let geometry=d;
  function sync(){
    const next=node.getAttribute('d');
    if(geometry!==next){
      geometry=next;
      group.replaceChildren(element('path',{d:next??''}));
    }
    for(const name of ['style','transform','fill']){
      const value=node.getAttribute(name);
      if(group.getAttribute(name)===value)continue;
      if(value===null)group.removeAttribute(name);else group.setAttribute(name,value);
    }
  }
  return {id:group.id,sync};
}

// Flatten a clipped source once in premultiplied colour before any attachment
// changes its coverage. Otherwise adding a parent mask can round colours again.
export function isolateClippedPaint(node,holder,defs,fresh){
  const style=getComputedStyle(node);
  if(style.clipPath==='none'&&style.maskImage==='none')return;
  const id=fresh(),mask=element('mask',{id,'mask-type':'alpha',maskContentUnits:'objectBoundingBox'});
  // Cover the full default SVG mask region, including its ten percent margins.
  mask.append(element('rect',{x:'-.1',y:'-.1',width:'1.2',height:'1.2',fill:'white'}));
  defs.append(mask);holder.setAttribute('mask','url(#'+id+')');
}

// Only woven surfaces temporarily move the source into a non-rendering prototype.
// Pin declarations whose cascade actually changes when a selector loses its ancestor.
export function selectorAppearance(svg,node) {
  const names=new Set(),styleRules=[];
  function collect(rules) {
    for (const rule of rules??[]) {
      if (rule.selectorText&&rule.style) {
        const properties=[...rule.style];properties.forEach(name=>names.add(name));styleRules.push([rule.selectorText,properties]);
      }
      if (rule.cssRules) collect(rule.cssRules);
    }
  }
  for (const style of svg.querySelectorAll('style')) collect(style.sheet?.cssRules);
  if (!names.size) return {apply(){},clear(){}};
  const before=[node,...node.querySelectorAll('*')].filter(n=>n.style).map(el=>{
    const css=getComputedStyle(el),matched=new Set();
    for (const [selector,properties] of styleRules) if (el.matches(selector)) properties.forEach(name=>matched.add(name));
    return [el,[...names].map(name=>[name,css.getPropertyValue(name),matched.has(name)])];
  });
  let changes=[];
  return {
    apply() {
      sourceAppearanceRoot(svg,node);
      for (const [el,properties] of before) {
        const css=getComputedStyle(el);
        for (const [name,rest,explicit] of properties) {
          // A native use shadow cannot match selectors outside its own instance subtree.
          if (!explicit&&css.getPropertyValue(name)===rest) continue;
          changes.push([el,name,el.style.getPropertyValue(name),el.style.getPropertyPriority(name)]);
          el.style.setProperty(name,rest,'important');
        }
      }
    },
    clear() {
      sourceAppearanceRoot(svg,node,false);
      for (const [el,name,prior,priority] of changes.reverse()) {
        if (prior) el.style.setProperty(name,prior,priority);else el.style.removeProperty(name);
      }
      changes=[];
    }
  };
}

export function authoredInstances(svg) {
  const result=new Map();
  for (const node of svg.querySelectorAll('use')) {
    const attr=[...node.attributes].find(a=>a.localName==='href');
    if (!attr?.value.startsWith('#')) continue;
    const id=attr.value.slice(1),list=result.get(id)??[];
    list.push((newId)=>node.setAttributeNS(attr.namespaceURI,attr.name,'#'+newId));result.set(id,list);
  }
  return result;
}

export function drawVisibility(node) {
  const inline=new Map(),computed=getComputedStyle(node);
  const opacity=Number(computed.opacity),display= computed.display,visibility=computed.visibility;
  function write(name,value) {
    if (value==null) {
      if (!inline.has(name)) return;
      const [v,p]=inline.get(name);if (v) node.style.setProperty(name,v,p);else node.style.removeProperty(name);
      inline.delete(name);return;
    }
    if (!inline.has(name)) inline.set(name,[node.style.getPropertyValue(name),node.style.getPropertyPriority(name)]);
    node.style.setProperty(name,value,'important');
  }
  return (alpha,visible,slot)=>{
    write('opacity',Math.abs(alpha-1)<1e-8?null:String(alpha*opacity));
    write('display',!visible||slot===false?'none':slot===true&&display==='none'?'inline':null);
    // An explicit visible here would escape a hidden actor when changing outfits.
    write('visibility',slot===true&&visibility!=='visible'?'inherit':null);
  };
}
