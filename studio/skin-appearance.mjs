import {sourceAppearanceRoot} from './vector-runtime-css.mjs';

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
    write('visibility',slot===true&&visibility!=='visible'?'visible':null);
  };
}
