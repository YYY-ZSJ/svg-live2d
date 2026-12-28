import {compositeOpacity} from './part-composite.mjs';
import {pickedSource} from './skin-surface.mjs';

// Keep routes before effects move, wrap or instance a source node. Never add
// tracking attributes to the drawing: selectors and the saved SVG stay intact.
export function recordParts(svg,parts){
  function walk(node,parent,path){
    let i=0;
    for(const child of node.children){
      const at=[...path,i++];
      if(child.id)walk(child,child.id,[]);
      else{
        parts.set(child,{node:child,ref:{...parent&&{parent},at,tag:child.localName}});
        walk(child,parent,at);
      }
    }
  }
  walk(svg,undefined,[]);
}

function attributes(node,svg,report,skins){
  let faded=false,skin;
  for(let p=node;p&&p!==svg;p=p.parentElement){
    const id=p.getAttribute('data-model-object')||p.id;
    skin??=skins.get(id);
    faded||=report.materials?.[id]?.alpha===0||report.modeling?.slotTints?.[id]?.[6]===0||
      compositeOpacity(p)==='0';
  }
  return {faded,skin};
}

function layerAt(svg,hit,pos,index,report,skins,parts){
  const event={target:hit,clientX:pos.x,clientY:pos.y};
  const id=pickedSource(svg,event,index,true,parts);
  const target=typeof id==='string'?id:undefined;
  const unnamed=id?.ref;
  if(!target&&!unnamed)return;
  const visible=attributes(hit,svg,report,skins);
  const source=target?svg.getElementById(target):id.node;
  const original=source&&source!==hit?attributes(source,svg,report,skins):visible;
  const state=visible.faded||original.faded?'transparent':'hit';
  return {state,target,skin:original.skin??visible.skin,unnamed};
}

// This is editor hit testing at the current pose. Opacity, masks and filters
// can make the perceived colour differ from the path that receives the click.
export function stageHits(svg,{index,model},report,points,pixels=false,parts){
  const skins=new Map(model.rig.skins?.map(s=>[s.target,s.id]));
  const {left,top,width,height}=svg.getBoundingClientRect();
  const view=svg.getScreenCTM(),back=view?.inverse();
  if(!width||!height||!Number.isFinite(back?.a))throw Error('无法量测当前画面');
  return points.map(point=>{
    const [x,y]=point;
    const pos=pixels?new DOMPoint(left+x+.5,top+y+.5):new DOMPoint(x,y).matrixTransform(view);
    const canvas=pixels?pos.matrixTransform(back):null;
    const stage=canvas?[+canvas.x.toFixed(10),+canvas.y.toFixed(10)]:point;
    if(pos.x<left||pos.y<top||pos.x>=left+width||pos.y>=top+height)
      return {state:'outside',point,stage};
    let first,behind,touched=false;
    for(const hit of svg.ownerDocument.elementsFromPoint(pos.x,pos.y)){
      if(hit===svg||!svg.contains(hit))continue;
      touched=true;
      const layer=layerAt(svg,hit,pos,index,report,skins,parts);
      if(!layer)continue;
      first??=layer;
      if(first.state==='hit')break;
      if(layer.state==='hit'){
        const {target,skin,unnamed}=layer;
        behind={...target?{target}:{unnamed},...skin&&{skin}};
        break;
      }
    }
    return {state:touched?'unidentified':'empty',point,stage,...first,behind};
  });
}