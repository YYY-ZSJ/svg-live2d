export function selectorList(source) {
  const list=[];let start=0,depth=0,quote='';
  for(let i=0;i<source.length;i++) {
    const c=source[i];
    if(c==='\\'){i++;continue;}
    if(quote){if(c===quote)quote='';continue;}
    if(c==='"' || c==="'"){quote=c;continue;}
    if('(['.includes(c))depth++;
    if(')]'.includes(c))depth--;
    if(c===',' && !depth){list.push(source.slice(start,i).trim());start=i+1;}
  }
  list.push(source.slice(start).trim());return list;
}
export const statefulSelector=/::|:(?:hover|active|focus[\w-]*|target(?:-within)?|visited|link|any-link|checked|enabled|disabled)\b/i;
const scopeMarkers=new WeakMap();

// cloneNode and reparenting rebuild <style> from its text and discard live CSSOM selector changes.
export function copyRenderedStyles(source,copy) {
  const original=source.querySelectorAll('style'),target=copy.querySelectorAll('style');
  for(let i=0;i<original.length;i++){
    const sheet=original[i].sheet;
    if(sheet)target[i].textContent=[...sheet.cssRules].map(rule=>rule.cssText).join('\n');
  }
}

export function sourceAppearanceRoot(svg,node,enabled=true) {
  const marker=scopeMarkers.get(svg);
  if(!marker)return false;
  if(enabled){node.setAttribute(marker+'-root','');if(!node.hasAttribute(marker))node.setAttribute(marker,'');}
  else node.removeAttribute(marker+'-root');
  return true;
}

function sourceViews(source,marker) {
  const all=n=>[n,...n.querySelectorAll('*')];
  const views=[{tree:source,original:all(source),scope:'['+marker+'-root]'}];
  const referenced=new Set();
  for(const node of source.querySelectorAll('use')) {
    const ref=node.getAttribute('href')??node.getAttributeNS('http://www.w3.org/1999/xlink','href');
    if(ref?.startsWith('#'))referenced.add(ref.slice(1));
  }
  for(const id of referenced){
    const target=source.getElementById(id);
    if(!target)continue;
    // The root of a use instance has no authored ancestor inside its reference tree.
    const name='v'+views.length,scope='['+marker+'-view="'+name+'"]:not(['+marker+'] *,['+marker+'-root])';
    views.push({tree:target.cloneNode(true),original:all(target),scope,name});
  }
  for(const view of views)view.index=new Map(all(view.tree).map((n,i)=>[n,i]));
  return views;
}

// Resolve static author selectors on the pristine XML hierarchy. Only the live drawing receives markers.
// The always-matching :is(original, *) retains that branch's specificity, including ID and :where() rules.
export function bindSourceSelectors(source,svg) {
  const sheets=[...svg.querySelectorAll('style')].map(s=>s.sheet).filter(Boolean);
  if(!sheets.length)return;
  const original=[source,...source.querySelectorAll('*')],live=[svg,...svg.querySelectorAll('*')];
  const index=new Map(original.map((el,i)=>[el,i])),tokens=original.map(()=>[]);
  let attr='data-studio-selector',suffix=0;
  while(svg.ownerDocument.querySelector('['+attr+'],['+attr+'-root],['+attr+'-view]'))attr='data-studio-selector-'+(++suffix);
  const views=sourceViews(source,attr);
  let next=0;
  function visit(rules) {
    for(const rule of rules) {
      if(rule.selectorText && rule.style) {
        const selectors=selectorList(rule.selectorText).map(sel=>{
          if(statefulSelector.test(sel))return sel.includes('::')?sel:sel+':where(['+attr+'])';
          const selections=[];
          for(const view of views){
            let matched;
            try{matched=[...view.tree.querySelectorAll(sel)];if(view.tree.matches(sel))matched.push(view.tree);}
            catch{return sel;}
            if(!matched.length)continue;
            const token='r'+next++,mark='['+attr+'~="'+token+'"]';
            for(const el of matched)tokens[index.get(view.original[view.index.get(el)])].push(token);
            selections.push(view.scope+' '+mark,view.scope+mark);
          }
          return selections.length?':where('+selections.join(',')+'):is('+sel+', *)':':not(*)';
        });
        rule.selectorText=selectors.join(',');
      }
      if(rule.cssRules?.length)visit(rule.cssRules);
    }
  }
  for(const sheet of sheets)visit(sheet.cssRules);
  scopeMarkers.set(svg,attr);
  svg.setAttribute(attr+'-root','');
  for(const view of views)if(view.name)live[index.get(view.original[0])].setAttribute(attr+'-view',view.name);
  for(let i=0;i<live.length;i++)live[i].setAttribute(attr,tokens[i].join(' '));
}
