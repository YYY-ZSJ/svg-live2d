import {mountDrawing} from './runtime.mjs';
import {sampleAuthoredMotion} from './motion-runtime.mjs';
import {alignBoneOverlay} from './modeling-chain-view.mjs';
import {element} from './svg-dom.mjs';
import {at} from './geometry.mjs';

export function isolateLayers(svg,ids){
  if(!ids.length)return;
  const keep=new Set(),parents=new Set(),roots=new Set();
  for(const id of ids){
    let node=svg.getElementById(id);
    if(!node)throw Error('找不到隔离图层 '+id);
    roots.add(node);
    while(node!==svg){keep.add(node);node=node.parentNode;parents.add(node);}
  }
  for(const parent of parents){
    // An active cage keeps its source hidden beside the visible triangle instances.
    if(parent.hasAttribute('data-model-surface')||[...roots].some(node=>node.contains(parent)))continue;
    for(const child of parent.children)
      if(!keep.has(child)&&!['defs','style','mask','clipPath','symbol'].includes(child.localName))child.style.display='none';
  }
}

export function ghostFrames(art,model,center,step,bone,target,local){
  const layer=document.createElement('div');
  layer.dataset.onion='';layer.style.cssText='position:absolute;inset:0;pointer-events:none;overflow:hidden';
  art.closest('#board').append(layer);
  try{
    const points=[],stroke=element('svg',{width:'100%',height:'100%',viewBox:model.view.join(' ')});
    stroke.style.cssText='position:absolute;inset:0';
    const markers=element('g');stroke.append(markers);layer.append(stroke);alignBoneOverlay(stroke,markers,art);
    for(const offset of [-2,-1,0,1,2]){
      const time=center+offset*step;
      if(time<0||time>model.animation.duration)continue;
      const host=document.createElement('div');
      host.style.cssText='position:absolute;inset:0;opacity:'+(!offset?0:Math.abs(offset)===1?.32:.16);
      layer.append(host);
      const ghost=mountDrawing(host.attachShadow({mode:'open'}),model);
      const {modeling}=ghost.draw(sampleAuthoredMotion(model,time),{time,animation:true});
      if(bone){
        const xy=at(modeling.bones[bone.id],local);
        points.push(xy);
        markers.append(element('circle',{cx:xy[0],cy:xy[1],r:model.view[2]/145,fill:offset<0?'#1a95dd':offset?'#ff7436':'#222'}));
      }
      if(offset)isolateLayers(ghost.svg,target);else host.remove();
    }
    markers.prepend(element('polyline',{points:points.join(' '),fill:'none',stroke:'#bd3958','stroke-width':model.view[2]/450}));
    layer.append(stroke);return {layer,points};
  }catch(e){layer.remove();throw e;}
}
