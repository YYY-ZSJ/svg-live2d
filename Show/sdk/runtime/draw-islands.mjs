import {element} from './svg-dom.mjs';

// Confirmed disjoint artwork may share one composite/matte per surface.
// Fall back to the source stack when a container carries appearance or an external reference.
export function collectDrawIslands(svg,rig,get,authoredUses=new Map()) {
  const out=new Map();
  if(svg.querySelector('style'))return out;
  const referenced=new Set([...svg.querySelectorAll('use')].map(el=>(el.getAttribute('href')??el.getAttributeNS('http://www.w3.org/1999/xlink','href')??'').slice(1)));
  const surfaces=new Map(rig.surfaces.map(s=>[s.id,s]));
  for(const layout of rig.drawIslands??[]){
    const parent=get(layout.parent), branches=[...parent.querySelectorAll('g')];
    const hasGroupAppearance=branches.some(el=>referenced.has(el.id)||[...el.attributes].some(a=>a.name!=='id'&&a.prefix!=='inkscape'));
    if(hasGroupAppearance || [...parent.querySelectorAll('*')].some(el=>!['g','path'].includes(el.localName)))continue;
    const paths=[...parent.querySelectorAll('path')], owners=new Map(), containers=new Map();
    for(const sid of layout.surfaces){
      containers.set(sid,element('g',{'data-draw-surface':sid}));
      for(const id of surfaces.get(sid).targets){
        if(owners.has(id))throw Error('绘制片段存在重复的表面归属 '+id);
        owners.set(id,sid);
      }
    }
    if(owners.size!==paths.length || paths.some(p=>!owners.has(p.id)||authoredUses.has(p.id)))continue;
    for(const path of paths)containers.get(owners.get(path.id)).append(path);
    for(const [sid,container] of containers){parent.append(container);out.set(sid,container);}
  }
  return out;
}
