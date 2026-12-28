import {element,fitMaskViewport,transform} from './svg-dom.mjs';
import {smooth} from './geometry.mjs';
const six=m=>[m.a,m.b,m.c,m.d,m.e,m.f];
function matteFor(node,defs,fresh){
  const mask=element('mask',{id:fresh(),maskUnits:'userSpaceOnUse'}),white=element('rect',{fill:'white'});
  mask.append(white);defs.append(mask);return {node,mask,white,patches:[]};
}
export const occlusionWeight=(r,pose)=>smooth((pose[r.driver]*r.direction-r.start)/(r.full-r.start));

export function bindOcclusion(rules,surfaces,get,defs,fresh,svg,reference=id=>id) {
  const mattes=new Map(), root=svg.getScreenCTM();
  rules.forEach((rule,i)=>{
    const surface=surfaces.find(s=>s.id===rule.regionSurface);
    for(const node of surface.elements){
      let record=mattes.get(node);
      if(!record){record=matteFor(node,defs,fresh);mattes.set(node,record);}
      const clip=element('clipPath',{id:fresh(),clipPathUnits:'userSpaceOnUse'}),[x,y,width,height]=rule.region;
      const rect=element('rect',{x,y,width,height});
      transform(rect,six(node.getScreenCTM().inverse().multiply(root)));clip.append(rect);defs.append(clip);
      const group=element('g',{'clip-path':'url(#'+clip.id+')'});
      const use=element('use',{href:'#'+reference(rule.foreground),style:'filter:brightness(0)'});
      group.append(use);record.mask.append(group);record.patches.push({i,group,use});
    }
  });
  return (pose,enabled)=>{
    const weights=rules.map(r=>enabled?occlusionWeight(r,pose):0);
    for(const {node,mask,white,patches} of mattes.values()){
      const active=patches.some(p=>weights[p.i]>0);
      if(!active){node.removeAttribute('mask');continue;}
      fitMaskViewport(svg,node,[mask,white]);node.setAttribute('mask','url(#'+mask.id+')');
      const inverse=node.getScreenCTM().inverse();
      for(const {i,group,use} of patches){
        group.setAttribute('opacity',enabled==='white-matte'?0:weights[i]);
        if(!weights[i])continue;
        // Mesh projection may retarget this use to the current drawn surface.
        const foreground=get(use.getAttribute('href').slice(1));
        transform(use,six(inverse.multiply(foreground.parentElement.getScreenCTM())));
      }
    }
    return weights;
  };
}
