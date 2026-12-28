import {at} from './geometry.mjs';
import {triangleArea} from './keyforms.mjs';
import {foldAreaTolerance} from './skin-surface.mjs';
import {element,importDrawing} from './svg-dom.mjs';
import {mountModeling} from './modeling-runtime.mjs';
import {warpPoint} from './modeling-deformers.mjs';
import {isolateLayers} from './onion-skin.mjs';

// The grid displays the input to this deformer, including its children.
// Applying the lattice in that frame keeps ancestors and bones out of the edit.
export function warpedMaterial({points,toLocal,mesh},grid,offsets){
  const after=offsets?.length?points.map(p=>warpPoint(p,grid,offsets)):points;
  // A reflected rest frame is valid. Only flag faces the current lattice
  // collapses or turns over relative to this deformer’s own input.
  const flips=[];
  if(after!==points)for(const [a,b,c] of mesh.triangles){
    const initial=triangleArea(points[a],points[b],points[c]);
    const area=triangleArea(after[a],after[b],after[c]);
    if(Math.abs(initial)>foldAreaTolerance&&Math.sign(initial)*area<=foldAreaTolerance){
      flips.push('M'+after[a]+'L'+after[b]+'L'+after[c]+'Z');
    }
  }
  const deltas=after.map((p,i)=>{
    const [x,y]=at(toLocal,p),[a,b]=mesh.vertices[i];
    return [x-a,y-b];
  });
  return {deltas,flips};
}

function bind(shadow,model,box,materials,grid){
  const {source,resources}=model;
  const svg=importDrawing(shadow,source.svg,box,resources,true);
  const skins=materials.map(({target,mesh})=>({id:target,target,mesh}));
  const forms=materials.filter(m=>!m.visible||m.opacity!==1).map(({target,visible,opacity})=>({
    id:target,target,axes:[],keys:[{at:[],value:{opacity,visible}}]
  }));
  const rig={skins,forms,parameters:{}};
  const apply=mountModeling(svg,{rig,source,animation:{duration:1,tracks:{}}});
  isolateLayers(svg,skins.map(s=>s.target));
  return (offsets,visible)=>{
    const editOffsets=Object.create(null),folds=[];
    for(const m of materials){
      const {deltas,flips}=warpedMaterial(m,grid,offsets);
      editOffsets[m.target]=deltas;
      for(const triangle of flips)folds.push(triangle);
    }
    if(visible)apply({},{editOffsets});
    return folds;
  };
}

export function warpArtwork(section,view){
  const stage=document.createElement('div'),art=document.createElement('div');
  const label=document.createElement('label'),show=document.createElement('input'),notice=document.createElement('output');
  stage.className='warp-stage';art.className='warp-art';art.setAttribute('aria-hidden','true');
  show.type='checkbox';show.checked=true;
  label.append(show,'显示受控画稿');notice.setAttribute('aria-label','局部画稿状态');
  view.before(stage,label,notice);stage.append(art,view);
  const shadow=art.attachShadow({mode:'open'});
  const flips=element('path',{fill:'#ef3d3888',stroke:'#bb2824','vector-effect':'non-scaling-stroke',
    'data-warp-fold':'','pointer-events':'none'});
  let draw,current;
  function refresh(model,box,materials,grid){
    draw=null;shadow.replaceChildren();
    show.disabled=!materials.length;
    notice.textContent=materials.length?'':'未绑定画稿';
    if(!materials.length)return;
    try{
      const paint=bind(shadow,model,box,materials,grid);
      draw=offsets=>{
        const paths=paint(offsets,show.checked),n=paths.length;
        flips.setAttribute('d',paths.join(''));
        notice.textContent=materials.length+' 层'+(n?' · 局部翻面 '+n+' 个三角形':'');
      };
    }catch(e){notice.textContent='画稿预览失败 · '+e.message;}
  }
  function paint(offsets){
    current=offsets;flips.removeAttribute('d');
    if(!draw)return;
    try{draw(offsets);}
    catch(e){shadow.replaceChildren();draw=null;notice.textContent='局部预览失败 · '+e.message;}
  }
  show.onchange=()=>{art.style.opacity=show.checked?'':'0';paint(current);};
  new ResizeObserver(()=>{if(stage.clientWidth)paint(current);}).observe(stage);
  return {stage,paint,refresh,flips};
}
