import {element,wrap} from './svg-dom.mjs';
import {copyRenderedStyles} from './vector-runtime-css.mjs';

const selections=new WeakMap();

// The normal SVG remains live for editing. Resolve a hit in a swapped region
// from the browser's painted source geometry, preserving overlying siblings.
export function crossingHit(svg,event){
  const info=selections.get(svg),hit=event.target;
  if(!info||!info.last.contains(hit))return hit;
  const p=new DOMPoint(event.clientX,event.clientY).matrixTransform(info.parent.getScreenCTM().inverse());
  if(!info.regions.some(([x,y,w,h])=>p.x>=x&&p.x<x+w&&p.y>=y&&p.y<y+h))return hit;
  return svg.ownerDocument.elementsFromPoint(event.clientX,event.clientY).find(n=>info.first.contains(n))??hit;
}

// Each image contains a complete, passive SVG document in an actual paint order.
// It is derived from the live vectors. Only the editable source enters project history.
export function documentOrders(svg,parent,first,last){
  // A mesh can insert or remove derived siblings of its source as the pose changes.
  // Keep the entire paint island in its original slot, including those siblings.
  first=wrap(first);last=wrap(last);
  const layers=[element('image'),element('image')],writer=new XMLSerializer(),lastXml=[];
  for(const layer of layers)layer.setAttribute('preserveAspectRatio','none');
  function update(rules,width,height){
    if(!rules.length){selections.delete(svg);return;}
    selections.set(svg,{parent,first,last,regions:rules.map(r=>r.region)});
    if(width<=0||height<=0)return;
    const copy=svg.cloneNode(true);copyRenderedStyles(svg,copy);
    copy.setAttribute('width',width);copy.setAttribute('height',height);
    const owner=parent===svg?copy:copy.getElementById(parent.id);
    const a=owner.children[[...parent.children].indexOf(first)],b=owner.children[[...parent.children].indexOf(last)];
    if(!a||!b)throw Error('局部绘序引用已变化，请重新检查前后绘片');
    for(const [i,layer] of layers.entries()){
      if(i){
        const slot=copy.ownerDocument.createComment('');
        a.replaceWith(slot);b.replaceWith(a);slot.replaceWith(b);
      }
      const xml=writer.serializeToString(copy);
      if(lastXml[i]!==xml){
        lastXml[i]=xml;layer.setAttribute('width',width);layer.setAttribute('height',height);
        layer.setAttribute('href','data:image/svg+xml;charset=utf-8,'+encodeURIComponent(xml));
      }
    }
  }
  return {layers,update};
}
