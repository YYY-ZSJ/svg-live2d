import {element,fitMaskViewport,wrap} from './svg-dom.mjs';
import {sourceFingerprint} from './source-identity.mjs';
import {viewportCrossing} from './crossing-viewport.mjs';
import {crossingDrawings} from './crossing-check.mjs';
import {sourceAppearanceRoot} from './vector-runtime-css.mjs';

function branch(parent,node){
  while(node&&node.parentNode!==parent)node=node.parentElement;
  if(!node)throw Error('运行时绘制片段已离开源父组，请检查绘制分区');
  return node;
}

function mountPair(svg,parent,nodes,ids,defs,fresh){
  const pair=element('g');
  const normal=element('g'),alternate=element('g'),inside=element('mask',{id:fresh(),maskUnits:'userSpaceOnUse',maskContentUnits:'userSpaceOnUse','mask-type':'alpha'});
  const outside=element('mask',{id:fresh(),maskUnits:'userSpaceOnUse',maskContentUnits:'userSpaceOnUse','mask-type':'luminance'});
  const white=element('rect',{fill:'white'});outside.append(white);defs.append(inside,outside);
  parent.insertBefore(pair,nodes[0]);pair.append(normal,alternate);normal.append(...nodes);
  const wrapPiece=(n,id)=>{
    const target=wrap(n);target.id=fresh();sourceAppearanceRoot(svg,target);
    return element('use',{href:'#'+target.id,'data-studio-crossing-source':id});
  };
  const copies=nodes.map((node,i)=>wrapPiece(node,ids[i]));
  alternate.append(copies.at(-1),...copies.slice(1,-1),copies[0]);alternate.setAttribute('mask','url(#'+inside.id+')');alternate.setAttribute('display','none');
  // Add the two complementary premultiplied coverages across a subpixel boundary.
  alternate.style.mixBlendMode='plus-lighter';
  let last='',clipped=[];
  return selected=>{
    const key=JSON.stringify(selected);
    if(key!==last){
      last=key;inside.replaceChildren();outside.replaceChildren(white);
      clipped=[];
      for(const region of selected){
        if(Array.isArray(region)){
          const [x,y,width,height]=region;
          inside.append(element('rect',{x,y,width,height}));outside.append(element('rect',{x,y,width,height,fill:'black'}));
        }else{
          const clip='url("#'+CSS.escape(region.stencil)+'")';
          const cover=element('rect',{fill:'white','clip-path':clip}),hole=element('rect',{fill:'black','clip-path':clip});
          inside.append(cover);outside.append(hole);clipped.push(cover,hole);
        }
      }
      if(!selected.length){normal.removeAttribute('mask');alternate.setAttribute('display','none');pair.style.removeProperty('isolation');}
      else{pair.style.isolation='isolate';normal.setAttribute('mask','url(#'+outside.id+')');alternate.removeAttribute('display');}
    }
    if(!selected.length)return;
    fitMaskViewport(svg,parent,[inside,outside,white,...clipped]);
  };
}

export function mountCrossings(svg,model,get,defs,fresh,index,pixelRatio){
  const pairs=new Map(),rules=model.rig.crossings??[];
  const fingerprint=rules.some(r=>r.coverage)?sourceFingerprint(model):null;let currentFrame=()=>svg;
  const oneSpan=new Set(rules.map(r=>r.lower)).size===1;const coverage={};
  for(const c of rules){
    let pair=pairs.get(c.lower);
    if(!pair){
      const parent=get(c.parent),list=crossingDrawings(index.get(c.parent));
      const ids=list.slice(list.indexOf(c.lower),list.indexOf(c.upper)+1),nodes=ids.map(id=>branch(parent,get(id)));
      let issue=null;
      if(new Set(nodes).size<nodes.length)issue='运行时绘制组覆盖多个交换对象，请拆分到可独立绘制的层';
      if(!issue&&nodes.some(n=>[n,...n.querySelectorAll('*')].some(el=>{
        const css=getComputedStyle(el);return css.mixBlendMode!=='normal'||(css.backdropFilter&&css.backdropFilter!=='none');
      })))issue='绘制区间依赖外部背景混合，请在具有独立混合背景的绘片上建立规则';
      let update=null;
      if(!issue){
        if(oneSpan){
          const simple=nodes.length===2&&rules.every(r=>!r.stencil);
          const v=viewportCrossing(svg,parent,nodes[0],nodes.at(-1),fresh,fingerprint,pixelRatio,simple);
          update=used=>Object.assign(coverage,v.update(used));currentFrame=()=>v.frame;
        }else{
          const local=mountPair(svg,parent,nodes,ids,defs,fresh);
          update=used=>local(used.map(r=>r.stencil?{stencil:r.stencil}:r.region));
        }
      }
      pair={rules:[],issue,update};pairs.set(c.lower,pair);
    }
    pair.rules.push(c);
  }
  const evaluate=(pose,enabled)=>{
    const active=[];
    for(const key of Object.keys(coverage))delete coverage[key];
    for(const pair of pairs.values()){
      const used=enabled?pair.rules.filter(r=>pose[r.parameter]>=r.range[0]&&pose[r.parameter]<=r.range[1]):[];
      if(pair.issue)continue;
      pair.update(used);active.push(...used.map(r=>r.id));
    }
    return active;
  };
  evaluate.frame=currentFrame;evaluate.coverage=coverage;
  evaluate.issues=Object.fromEntries([...pairs.values()].filter(p=>p.issue).flatMap(p=>p.rules.map(c=>[c.id,p.issue])));
  return evaluate;
}
