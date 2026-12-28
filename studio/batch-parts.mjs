import {clipTargets} from './drawing-order.mjs';
import {colorModes,needsFilter,opacityOf} from './part-blend.mjs';
import {drawable} from './drawing-layers.mjs';

const emptyStack=Object.freeze([]);
const actorLayer=Object.freeze({mode:'normal',actor:true});

// Resolve the cascade before changing the atlas-only tree. The backdrop is the
// live composited scene, never the transparent surface used to sample a texture.
function sourceBlends(svg,groups,targets){
  const layers=[];
  for(const node of svg.querySelectorAll('*')){
    const mode=getComputedStyle(node).mixBlendMode;
    if(mode==='normal')continue;
    if(!drawable(node)||(!Object.hasOwn(colorModes,mode)&&mode!=='plus-lighter'))
      throw Error('混合模式需要 SVG '+(node.id||node.localName));
    for(let p=node.parentElement;p!==svg;p=p.parentElement){
      if(!drawable(p))throw Error('资源内混合模式需要 SVG '+node.id);
      if(!groups.has(p)&&getComputedStyle(p).isolation==='isolate')groups.set(p,{mode:'normal'});
    }
    // An authored Studio composite wraps the same node in its own isolated layer.
    if(!groups.has(node))groups.set(node,{mode});
    if(node.id)targets.add(node.id);
    layers.push(node);
  }
  for(const node of layers)node.style.setProperty('mix-blend-mode','normal','important');
  return layers;
}

export function partStack(svg,rig,targets){
  const clips=rig.attachments?.filter(a=>a.kind==='clip')??[];
  const groups=new Map(),resources=new Map();
  for(const rule of rig.composites??[]){
    const node=svg.getElementById(rule.target);
    groups.set(node,rule);targets.add(rule.target);
  }
  const blends=sourceBlends(svg,groups,targets);
  let edges=0;
  for(const clip of clips){
    const shape=rig.attachments.find(a=>a.id===clip.bounds);
    if(shape)edges=Math.max(edges,shape.points.length);
    for(const target of clipTargets(rig,clip)){
      targets.add(target);
      const node=svg.getElementById(target),rule=groups.get(node);
      if(shape)groups.set(node,{...rule,target,clips:[...rule?.clips??[],clip.id]});
      else resources.set(node,[...resources.get(node)??[],{target,attachment:clip}]);
    }
  }
  for(const [node,rule] of groups){
    const parent=node.parentElement;
    if(needsFilter(rule)&&parent!==svg&&!groups.has(parent))groups.set(parent,{mode:'normal'});
  }
  function path(node){
    const stack=[];
    for(let n=node;n&&n!==svg;n=n.parentElement){
      if(resources.has(n))stack.unshift(...resources.get(n));
      if(groups.has(n))stack.unshift(groups.get(n));
    }
    return stack;
  }
  function include(node,extra){
    // A pure opacity group can disappear or flatten at its endpoints. Preserve
    // isolation if a nested blend might otherwise see a different backdrop.
    if(groups.get(node)?.clips&&extra.area)throw Error('动态蒙版区域与附件叠加需要 SVG '+node.id);
    if(!extra.groupTint&&!groups.has(node)&&!blends.length&&!rig.composites?.length&&!extra.stencil&&!extra.area&&!extra.meshMask&&extra.sourceAlpha===1){
      extra.pureOpacity=true;
      if(extra.opacityRecord)extra.opacityRecord.pureOpacity=true;
    }
    groups.set(node,{...groups.get(node),...extra});
  }
  return {path,edges,include,resources,blends,canClip:node=>!groups.get(node)?.clips,get active(){return groups.size+resources.size>0;}};
}

export function paintParts(gpu,clip,pose,{attachments,bones,slotTints},viewport,states,drawMask,colors){
  let previous=[];
  const active=(id,target)=>attachments[id]?.active&&(!attachments[id].targets||attachments[id].targets.includes(target));
  const isolated=rule=>(states.get(rule.opacityRecord)?.isolatedAlpha??1)*(colors.get(rule.materialTarget)?.[6]??1);
  const enabled=rule=>rule.pureOpacity?isolated(rule)!==1:!rule.attachment||active(rule.attachment.id,rule.target);
  gpu.open(clip);
  function enter(stack=emptyStack){
    let joint=0;
    while(joint<stack.length&&joint<previous.length&&stack[joint]===previous[joint])joint++;
    for(let i=previous.length-1;i>=joint;i--){
      const rule=previous[i];
      if(!enabled(rule))continue;
      if(rule.meshMask)drawMask([rule.meshMask],rule.attachment?.inverse);
      if(rule.regions)drawMask(rule.regions,rule.outside);
      const mask=rule.clips?.find(id=>active(id,rule.target));
      const tint=rule.groupTint?{color:colors.get(rule.materialTarget),slot:slotTints?.[rule.materialTarget]}:null;
      const alpha=opacityOf(rule,pose)*(rule.sourceAlpha??1)*isolated(rule)*(tint?.slot?.[6]??1);
      const matrix=rule.attachment?.bone?bones[rule.attachment.bone]:
        rule.stencil?.boxTransform?.(states)??states.get(rule.stencil?.owner)?.matrix;
      gpu.close(rule,alpha,mask?attachments[mask]:rule.area?.(states,pose)??null,viewport,matrix,tint);
    }
    for(let i=joint;i<stack.length;i++)if(enabled(stack[i]))gpu.open();
    previous=stack;
  }
  return {enter,finish(){enter([]);gpu.close(actorLayer,1);}};
}
