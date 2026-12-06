import {element,fitMaskViewport,wrap} from './svg-dom.mjs';
import {clipSampleShape,coveragePaths,matchesCoverage} from './crossing-coverage.mjs';
import {sourceAppearanceRoot,copyRenderedStyles} from './vector-runtime-css.mjs';
import {documentOrders} from './crossing-documents.mjs';

const definitions=new Set(['defs','style','metadata','title','desc','linearGradient','radialGradient','pattern','mask','clipPath','filter','marker','symbol']);
const matrixText=m=>'matrix('+[m.a,m.b,m.c,m.d,m.e,m.f].join(' ')+')';
function set(el,key,value){if(el.getAttribute(key)!==String(value))el.setAttribute(key,value);}

// Share the live paint nodes, including deformed paths. Only the ancestry to the local swap is duplicated.
function mirror(svg,owner,first,last,fresh){
  const ancestry=new Set();
  for(let n=owner;n&&n!==svg;n=n.parentElement)ancestry.add(n);
  const copies=[];
  function paint(node){
    const copy=node.cloneNode(false);copy.removeAttribute('id');copies.push([node,copy]);
    const children=[...node.children];
    if(node===owner){
      const i=children.indexOf(first),j=children.indexOf(last);
      [children[i],children[j]]=[children[j],children[i]];
    }
    for(const child of children){
      if(definitions.has(child.localName))continue;
      if(ancestry.has(child))copy.append(paint(child));
      else{
        const wrapped=wrap(child);wrapped.id=fresh();sourceAppearanceRoot(svg,wrapped);
        copy.append(element('use',{href:'#'+wrapped.id,'data-studio-crossing-source':child.id}));
      }
    }
    return copy;
  }
  const alternate=paint(svg);
  // Animation changes transforms, opacity and visibility on these ancestors. Keep only one authority for them.
  let old=[];
  function sync(){
    for(let i=0;i<copies.length;i++){
      const [live,copy]=copies[i],attributes=[...live.attributes].filter(a=>a.name!=='id');
      const values=attributes.map(a=>[a.name,a.value]),encoded=JSON.stringify(values);
      if(old[i]===encoded)continue;
      const names=new Set(values.map(v=>v[0]));
      for(const a of [...copy.attributes])if(!names.has(a.name))copy.removeAttribute(a.name);
      for(const [name,value] of values)set(copy,name,value);
      old[i]=encoded;
    }
  }
  return {alternate,sync};
}

export function viewportCrossing(svg,parent,first,last,fresh,fingerprint,pixelRatio,useDocuments=false){
  copyRenderedStyles(svg,svg);
  const documents=useDocuments?documentOrders(svg,parent,first,last):null;
  const reflected=documents?null:mirror(svg,parent,first,last,fresh);
  const frame=element('svg',{width:'100%',height:'100%','data-studio-viewport-crossing':''});
  const stack=element('g'),normal=element('g'),reverse=element('g'),defs=element('defs');
  const live=documents?element('g',{opacity:0}):normal;
  svg.before(frame);frame.append(defs,stack);stack.append(normal,reverse);live.append(svg);
  if(documents){
    stack.before(live);stack.style.pointerEvents='none';
    normal.append(documents.layers[0]);reverse.append(documents.layers[1]);
  }else reverse.append(reflected.alternate);
  reverse.style.mixBlendMode='plus-lighter';reverse.style.pointerEvents='none';reverse.setAttribute('display','none');
  const masks=['luminance','alpha'].map(type=>element('mask',{id:fresh(),'mask-type':type,maskUnits:'userSpaceOnUse',maskContentUnits:'userSpaceOnUse'}));
  const white=element('rect',{fill:'white',width:'100%',height:'100%'}),maps=masks.map(()=>element('g'));
  masks[0].append(white,maps[0]);masks[1].append(maps[1]);defs.append(...masks);
  const pixels=masks.map(mask=>{const g=element('g');mask.append(g);return g;});
  let previous=null,covers=[];
  function update(rules){
    const modes={};
    if(!rules.length){
      documents?.update(rules);
      if(frame.parentNode){frame.before(svg);frame.remove();}
      previous=null;return modes;
    }
    if(!frame.parentNode){svg.before(frame);live.append(svg);}
    const {width,height}=frame.getBoundingClientRect();
    if(documents)documents.update(rules,width,height);else reflected.sync();
    const world=frame.getScreenCTM().inverse().multiply(parent.getScreenCTM());
    for(const r of rules){
      const c=r.coverage,shape=c&&clipSampleShape(svg.getElementById(r.stencil));
      modes[r.id]=matchesCoverage(c,shape,world,frame,fingerprint,pixelRatio)?'registered-pixels':'vector';
    }
    const key=JSON.stringify(modes);
    if(key!==previous){
      previous=key;covers=[];[...maps,...pixels].forEach(g=>g.replaceChildren());
      for(const r of rules){
        if(modes[r.id]==='registered-pixels'){
          for(const [opacity,d] of coveragePaths(r.coverage.runs))
            pixels.forEach((g,i)=>g.append(element('path',{d,fill:i?'white':'black',opacity})));
        }else maps.forEach((g,i)=>{
          const rect=element('rect',{fill:i?'white':'black'});
          if(r.stencil){rect.setAttribute('clip-path','url("#'+CSS.escape(r.stencil)+'")');covers.push(rect);}
          else ['x','y','width','height'].forEach((k,j)=>set(rect,k,r.region[j]));
          g.append(rect);
        });
      }
      stack.style.isolation='isolate';normal.setAttribute('mask','url(#'+masks[0].id+')');
      reverse.setAttribute('mask','url(#'+masks[1].id+')');reverse.removeAttribute('display');
    }
    for(const m of maps)set(m,'transform',matrixText(world));
    for(const m of masks){set(m,'x',0);set(m,'y',0);set(m,'width',width);set(m,'height',height);}
    if(covers.length)fitMaskViewport(svg,parent,covers);
    return modes;
  }
  return {get frame(){return frame.parentNode?frame:svg;},update};
}
