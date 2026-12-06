import {invert,unit} from './geometry.mjs';
import {relativeSpace} from './exposure-render.mjs';
import {materialPathCompiler,drawMaterialPath,materialAffineWindow,simpleDiskBoundary} from './mesh-bezier.mjs';

const paintEffects=['clip-path','mask-image','filter','marker-start','marker-mid','marker-end'];
const metadata=new Set(['title','desc','metadata']);
const sampledPaint='材质含原生描边或非实色填充';

function controlOverlap(svg,node,model){
  const {rig,animation}=model;
  const related=id=>{const el=id&&svg.getElementById(id);return el&&(el.contains(node)||node.contains(el));};
  if([rig,animation,...animation.clips??[]].some(a=>a.materials?.some(m=>related(m.target))))return '材质由动画轨道或参数控制';
  if(rig.attachments?.some(a=>a.kind==='clip'&&related(a.target)))return '材质使用可切换的裁剪附件';
  const idList=[...(rig.bone?.members??[]),...rig.surfaces.flatMap(s=>s.targets),...rig.strands.map(s=>s.target),
    ...rig.eyes.flatMap(e=>[e.aperture,...Object.values(e.members).flat()]),...(rig.physics??[]).map(p=>p.target),
    ...(rig.forms??[]).map(f=>f.target),...(rig.skins??[]).map(s=>s.target),
    ...(rig.deformers??[]).flatMap(d=>d.targets??[]),...(rig.inkBindings??[]).map(i=>i.piece??i.target),
    ...(rig.slots??[]).flatMap(s=>Object.values(s.choices))];
  if(idList.some(id=>{const el=id&&svg.getElementById(id);return el&&el!==node&&node.contains(el);}))return '子绘图另有运动或可见性控制';
  return null;
}

function inspectPaint(svg,node){
  for(const ref of svg.querySelectorAll('use,textPath,mpath')){
    const id=ref.href?.baseVal;
    const el=id?.startsWith('#')&&svg.getElementById(id.slice(1));
    if(el&&node.contains(el)&&!node.contains(ref))return '原稿的其他实例引用此材质或其内部笔触';
  }
  // CSS geometry, selectors that depend on d, and animated styles cannot be baked into display d.
  if([...svg.querySelectorAll('style')].some(s=>/(?:^|[;{])\s*d\s*:|\[\s*d\s*[=~|^$*\]]|@keyframes/i.test(s.textContent)))
    return '原稿样式表控制路径几何或动画';
  for(const el of [node,...node.querySelectorAll('*')]){
    if(metadata.has(el.localName))continue;
    if(!['path','g'].includes(el.localName))return '材质含有 '+el.localName+' 图元';
    const css=getComputedStyle(el);
    if(paintEffects.some(k=>{const v=css.getPropertyValue(k);return v&&v!=='none';}))return '材质含裁剪、蒙版、滤镜或标记';
    if(['fill-box','stroke-box'].includes(css.transformBox)&&css.transform!=='none')return '局部变换依赖变形后边界框';
    if(el.style.getPropertyValue('d')||css.mixBlendMode!=='normal')return '材质含 CSS 路径或混合模式';
    if(el.localName==='path'&&(css.stroke!=='none'||/url\(|context-/i.test(css.fill)))return sampledPaint;
  }
  return null;
}

function paintBounds(svg,node){
  if(node.localName!=='path'||node.childElementCount)return null;
  if([...svg.querySelectorAll('style')].some(s=>/\[\s*(?:transform|style)\b/i.test(s.textContent)))return null;
  const css=getComputedStyle(node),{x,y,width,height}=node.getBBox();
  if(!width&&!height)return null;
  let pad=0;
  if(css.stroke!=='none'){
    if(css.vectorEffect!=='none'||!css.strokeWidth.endsWith('px')||css.strokeLinejoin==='arcs')return null;
    // getBBox() omits strokes. This bound includes square caps and projected miter joins.
    const limit=css.strokeLinejoin.startsWith('miter')?Number(css.strokeMiterlimit):1;
    pad=Number.parseFloat(css.strokeWidth)*Math.max(Math.SQRT2,limit)/2;
    if(!Number.isFinite(pad))return null;
  }
  return [x-pad,y-pad,x+width+pad,y+height+pad];
}

function visiblePaths(node){
  const paths=node.localName==='path'?[node]:[...node.querySelectorAll('path')];
  return paths.filter(p=>{
    for(let n=p;n!==node.parentElement;n=n.parentElement)if(getComputedStyle(n).display==='none')return false;
    return true;
  });
}

export function makeLinkedPathSurface(svg,node,model,mesh,sampling,direct){
  let source=[],active=false,tiles,reason=controlOverlap(svg,node,model)??inspectPaint(svg,node);
  const boundary=simpleDiskBoundary(mesh);
  const disk=(!reason||reason===sampledPaint)&&boundary(mesh.vertices);
  const affineOnPaint=disk&&direct?materialAffineWindow(mesh,paintBounds(svg,node)):null;
  if(!reason&&!disk)reason='静止材质网格需要单一无自交边界';
  if(!reason){
    const compile=materialPathCompiler(mesh);
    try{
      source=visiblePaths(node).map(path=>{
        const into=relativeSpace(node,path),d=path.getAttribute('d');
        return {path,d,pieces:compile(d,into),back:invert(into)};
      });
    }catch(e){reason=e.message;}
  }
  function restore(){
    if(!active)return;
    for(const {path,d} of source)path.setAttribute('d',d);
    active=false;
  }
  let rendering={method:'source-affine'};
  return {
    get holder(){return tiles?.holder.isConnected?tiles.holder:node;},
    get rendering(){return rendering;},
    apply(matrices,vertices,folds){
      const invalid=(!reason||affineOnPaint)&&(folds.length?'材质三角退化或翻折':!boundary(vertices)?'材质网格外边界相交':null);
      const affine=affineOnPaint&&!invalid&&affineOnPaint(matrices);
      if(affine){
        restore();tiles?.clear();direct(affine===unit?null:affine);
        rendering={method:'source-affine'};return;
      }
      const failure=reason||invalid;
      if(failure){
        restore();tiles??=sampling();tiles.apply(matrices,vertices);
        rendering={method:'svg-sampling',reason:failure};return;
      }
      tiles?.clear();
      for(const s of source)s.path.setAttribute('d',drawMaterialPath(s.pieces,matrices,s.back));
      active=true;rendering={method:'bezier-paths',paths:source.length};
    },
    clear(){restore();tiles?.clear();rendering={method:'source-affine'};}
  };
}
