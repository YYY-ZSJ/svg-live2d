import {element,wrap} from './svg-dom.mjs';
import {sourceAppearanceRoot} from './vector-runtime-css.mjs';

function branch(parent,node){
  while(node&&node.parentNode!==parent)node=node.parentElement;
  if(!node)throw Error('运行时绘制片段已离开源父组，请检查绘制分区');
  return node;
}

function mountPair(svg,parent,low,high,defs,fresh,lowId,highId){
  const pair=element('g');
  const normal=element('g'),alternate=element('g'),inside=element('mask',{id:fresh(),maskUnits:'userSpaceOnUse',maskContentUnits:'userSpaceOnUse','mask-type':'alpha'});
  const outside=element('mask',{id:fresh(),maskUnits:'userSpaceOnUse',maskContentUnits:'userSpaceOnUse','mask-type':'luminance'});
  const white=element('rect',{fill:'white'});outside.append(white);defs.append(inside,outside);
  parent.insertBefore(pair,low);pair.append(normal,alternate);normal.append(low,high);
  const wrapPiece=(n,id)=>{
    const target=wrap(n);target.id=fresh();sourceAppearanceRoot(svg,target);
    return element('use',{href:'#'+target.id,'data-studio-crossing-source':id});
  };
  const lower=wrapPiece(low,lowId),upper=wrapPiece(high,highId);
  alternate.append(upper,lower);alternate.setAttribute('mask','url(#'+inside.id+')');alternate.setAttribute('display','none');
  // Add the two complementary premultiplied coverages across a subpixel boundary.
  alternate.style.mixBlendMode='plus-lighter';
  let last='';
  return selected=>{
    const key=JSON.stringify(selected);
    if(key!==last){
      last=key;inside.replaceChildren();outside.replaceChildren(white);
      for(const [x,y,width,height] of selected){
        inside.append(element('rect',{x,y,width,height}));outside.append(element('rect',{x,y,width,height,fill:'black'}));
      }
      if(!selected.length){normal.removeAttribute('mask');alternate.setAttribute('display','none');pair.style.removeProperty('isolation');}
      else{pair.style.isolation='isolate';normal.setAttribute('mask','url(#'+outside.id+')');alternate.removeAttribute('display');}
    }
    if(!selected.length)return;
    // The complement covers the actual viewport expressed in the moving parent's local coordinates.
    const rect=svg.viewBox.baseVal,local=parent.getScreenCTM().inverse().multiply(svg.getScreenCTM());
    const corners=[rect.x,rect.x+rect.width].flatMap(x=>[rect.y,rect.y+rect.height].map(y=>new DOMPoint(x,y).matrixTransform(local)));
    const xs=corners.map(p=>p.x),ys=corners.map(p=>p.y),x=Math.floor(Math.min(...xs))-1,y=Math.floor(Math.min(...ys))-1;
    const bounds={x,y,width:Math.ceil(Math.max(...xs))-x+1,height:Math.ceil(Math.max(...ys))-y+1};
    for(const [name,value] of Object.entries(bounds))for(const el of [inside,outside,white])if(el.getAttribute(name)!==String(value))el.setAttribute(name,String(value));
  };
}

export function mountCrossings(svg,model,get,defs,fresh){
  const pairs=new Map();
  for(const c of model.rig.crossings??[]){
    let pair=pairs.get(c.lower);
    if(!pair){
      const p=get(c.parent),lower=branch(p,get(c.lower)),upper=branch(p,get(c.upper));
      if(lower===upper)throw Error('绘制分区合并了两个局部交换对象');
      pair={rules:[],update:mountPair(svg,p,lower,upper,defs,fresh,c.lower,c.upper)};pairs.set(c.lower,pair);
    }
    pair.rules.push(c);
  }
  return (pose,enabled)=>{
    const active=[];
    for(const pair of pairs.values()){
      const used=enabled?pair.rules.filter(r=>pose[r.parameter]>=r.range[0]&&pose[r.parameter]<=r.range[1]):[];
      pair.update(used.map(r=>r.region));active.push(...used.map(r=>r.id));
    }
    return active;
  };
}
