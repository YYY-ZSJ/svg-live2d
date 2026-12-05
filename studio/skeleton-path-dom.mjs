import {invert,mul,unit} from './geometry.mjs';
import {pathGuide} from './skeleton-path.mjs';

const matrix=m=>[m.a,m.b,m.c,m.d,m.e,m.f];

export function bindPathGuides(svg,records,rules){
  const byRule=new Map(),owners=new Set();
  for(const c of rules.filter(v=>v.type==='path')){
    const el=svg.getElementById(c.path),ancestors=records.filter(r=>r.skin?.weights&&r.node.contains(el));
    const attached=ancestors.map(r=>{owners.add(r);return {r,bone:Object.entries(r.skin.weights).find(([,w])=>w>0)[0]};});
    byRule.set(c,{el,attached});
  }
  function reset(){for(const r of owners)r.direct(null);}
  function resolve(c,deltaAtStep){
    const record=byRule.get(c),{el,attached}=record,d=el.getAttribute('d');
    const viewport=svg.getScreenCTM().inverse(),basis=node=>matrix(viewport.multiply(node.getScreenCTM()));
    let inherited=unit,effect=unit;
    for(const {r,bone} of attached){
      const next=deltaAtStep(bone),base=basis(r.node),local=mul(r.rootInverse,mul(invert(inherited),mul(next,r.root)));
      effect=mul(effect,mul(base,mul(local,invert(base))));inherited=next;
    }
    const m=mul(effect,basis(el));
    if(!record.guide||d!==record.d||m.some((v,i)=>Math.abs(v-record.matrix[i])>1e-10)){
      record.guide=pathGuide(d,m,c.tolerance);record.matrix=m;record.d=d;
    }
    return record.guide;
  }
  return {reset,resolve};
}
