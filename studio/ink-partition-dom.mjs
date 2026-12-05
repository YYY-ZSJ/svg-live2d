import {element} from './svg-dom.mjs';
import {at,invert,mul} from './geometry.mjs';
import {nearUnit} from './skin-surface.mjs';
import {relativeSpace} from './exposure-render.mjs';
import {selectorAppearance} from './skin-appearance.mjs';

// At rest we display the original single paint operation. Two antialiased complementary
// clips would otherwise leave a faint seam even at a zero displacement.
export function mountInkPartitions(svg,rig){
  const pieces=new Map();
  for(const r of rig.inkBindings??[]){
    if(r.mode!=='local')continue;
    const source=svg.getElementById(r.target),piece=svg.getElementById(r.piece),shape=svg.getElementById(r.stencil);
    const defs=shape.parentElement,parent=source.parentElement,appearance=selectorAppearance(svg,source);
    const fresh=kind=>{let id=r.id+'-'+kind;while(svg.getElementById(id))id+='-';return id;};
    const outside=element('clipPath',{id:fresh('outside'),clipPathUnits:'userSpaceOnUse'});
    const inside=element('clipPath',{id:fresh('inside'),clipPathUnits:'userSpaceOnUse'});
    const holder=element('g',{'clip-path':'url(#'+outside.id+')'});
    const replica=element('g',{'clip-path':'url(#'+inside.id+')',display:'none'});
    replica.append(element('use',{href:'#'+source.id}));piece.append(replica);
    // getBBox is in the path's local plane; include the full viewport and source bounds
    // so the complement also spans ink outside the visible rest frame.
    const box=source.getBBox(),view=svg.viewBox.baseVal;
    const local=shape.transform.baseVal.consolidate()?.matrix;
    const sm=local?[local.a,local.b,local.c,local.d,local.e,local.f]:[1,0,0,1,0,0],back=invert(sm);
    const corners=(m,x,y,w,h)=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]].map(p=>at(m,p));
    const all=[...corners(mul(back,relativeSpace(parent,source)),box.x,box.y,box.width,box.height),
      ...corners(mul(back,relativeSpace(parent,svg)),view.x,view.y,view.width,view.height)];
    const xs=all.map(p=>p[0]),ys=all.map(p=>p[1]),pad=Math.max(Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys),1);
    const l=Math.min(...xs)-pad,t=Math.min(...ys)-pad,h=Math.max(...ys)+pad,b=Math.max(...xs)+pad;
    const attrs={'clip-rule':'evenodd',transform:'matrix('+sm.join(' ')+')'},d=shape.getAttribute('d');
    outside.append(element('path',{...attrs,d:'M'+l+' '+t+'H'+b+'V'+h+'H'+l+'Z'+d}));inside.append(element('path',{...attrs,d}));
    defs.append(outside,inside);
    let last=false;
    pieces.set(r.piece,result=>{
      const active=!result.affine||!nearUnit(result.affine);
      if(active===last)return;last=active;
      if(active){source.before(holder);holder.append(source);appearance.apply();replica.removeAttribute('display');}
      else{holder.replaceWith(source);appearance.clear();replica.setAttribute('display','none');}
    });
  }
  return pieces;
}
