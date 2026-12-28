import {pathSegments} from './path-data.mjs';
import {shapeTags,shapeDisplay} from './mesh-shape-path.mjs';
import {localBlur} from './mesh-blur-region.mjs';
import {geometryStyle,pathStyle} from './vector-layout-geometry.mjs';
import {clipTargets} from './drawing-order.mjs';
import {at,invert,mul,unit} from './geometry.mjs';
import {selectorAppearance} from './skin-appearance.mjs';
import {bindSpringTransform} from './dynamics-transform.mjs';
import {relativeSpace} from './exposure-render.mjs';
import {materialPathCompiler,drawMaterialPath,materialAffineWindow,simpleDiskBoundary,originalPathPlan} from './mesh-bezier.mjs';

const paintEffects=['clip-path','mask-image','marker-start','marker-mid','marker-end'];
const metadata=new Set(['title','desc','metadata']);
const sampledPaint='材质含原生描边或非实色填充';

function controlOverlap(svg,node,model){
  const {rig,animation}=model;
  const related=id=>{const el=id&&svg.getElementById(id);return el&&(el.contains(node)||node.contains(el));};
  if([rig,animation,...animation.clips??[]].some(a=>a.materials?.some(m=>related(m.target))))return '材质由动画轨道或参数控制';
  if(rig.attachments?.some(a=>a.kind==='clip'&&clipTargets(rig,a).some(related)))return '材质使用可切换的裁剪附件';
  const idList=[...(rig.bone?.members??[]),...rig.surfaces.flatMap(s=>s.targets),...rig.strands.map(s=>s.target),
    ...rig.eyes.flatMap(e=>[e.aperture,...Object.values(e.members).flat()]),...(rig.physics??[]).map(p=>p.target),
    ...(rig.forms??[]).map(f=>f.target),...(rig.skins??[]).map(s=>s.target),
    ...(rig.deformers??[]).flatMap(d=>d.targets??[]),...(rig.inkBindings??[]).map(i=>i.piece??i.target),
    ...(rig.orders??[]).flatMap(o=>o.targets),...(rig.curves??[]).map(c=>c.target),...(rig.meshLinks??[]).map(l=>l.target),
    ...(rig.slots??[]).flatMap(s=>Object.values(s.choices))];
  if(idList.some(id=>{const el=id&&svg.getElementById(id);return el&&el!==node&&node.contains(el);}))return '子绘图另有运动或可见性控制';
  return null;
}

function inspectPaint(svg,node,native){
  if(node.matches(shapeTags))return '绑定根为 '+node.localName+'，需要保留原节点。可绑定外层绘制组';
  const shapes=node.querySelector(shapeTags);
  if(shapes&&svg.querySelector('style'))return '原稿含 CSS 样式表，替换图元可能改变标签或同级选择器';
  for(const ref of svg.querySelectorAll('use,textPath,mpath,animate,animateMotion,animateTransform,set')){
    const id=ref.href?.baseVal??ref.getAttribute('href')??ref.getAttribute('xlink:href');
    const el=id?.startsWith('#')&&svg.getElementById(id.slice(1));
    if(el&&node.contains(el)&&!node.contains(ref))return '原稿的外部实例或动画引用此材质或其内部笔触';
  }
  // CSS geometry, selectors that depend on d, and animated styles cannot be baked into display d.
  if([...svg.querySelectorAll('style')].some(s=>pathStyle.test(s.textContent)))
    return '原稿样式表控制路径几何或动画';
  for(const el of [node,...node.querySelectorAll('*')]){
    if(metadata.has(el.localName))continue;
    const shape=el.matches(shapeTags);
    if(!shape&&!['path','g'].includes(el.localName))return '材质含有 '+el.localName+' 图元';
    const css=getComputedStyle(el);
    const filtered=css.filter!=='none';
    if(filtered&&(el===node||el.localName!=='path')||paintEffects.some(k=>{const v=css.getPropertyValue(k);return v&&v!=='none';}))return '材质含裁剪、蒙版、滤镜或标记';
    if(['fill-box','stroke-box'].includes(css.transformBox)&&css.transform!=='none')return '局部变换依赖变形后边界框';
    if(el.style.getPropertyValue('d')||css.mixBlendMode!=='normal')return '材质含 CSS 路径或混合模式';
    if(shapes){
      if(geometryStyle.test(el.style.cssText))return '混合图元的几何或变换由行内 CSS 控制';
      if(Number(css.opacity)!==1||Number(css.fillOpacity)!==1||/^rgba\(|\s\/\s/i.test(css.fill))
        return '混合图元有半透明填充或不透明度，需保留原图层合成';
    }
    if(el.localName==='g')continue;
    if(filtered||css.stroke!=='none'||/url\(|context-/i.test(css.fill)){
      if(shape)return el.localName+' 图元含原生描边或非实色填充';
      native.add(el);
    }
  }
  if(native.size&&node.localName==='g'&&svg.querySelector('style'))return sampledPaint+'，CSS 样式表可能影响分层采样';
  if(native.size&&(node.localName!=='g'||(!shapes&&native.size===node.querySelectorAll('path').length)))return sampledPaint;
  return null;
}

function paintBounds(svg,node){
  if(node.localName!=='path'||node.childElementCount)return null;
  if([...svg.querySelectorAll('style')].some(s=>/\[\s*(?:transform|style)\b/i.test(s.textContent)))return null;
  const css=getComputedStyle(node);
  if(css.filter!=='none')return localBlur(svg,node,css);
  const {x,y,width,height}=node.getBBox();
  if(!width&&!height)return null;
  let pad=0;
  if(css.stroke!=='none'){
    if(css.vectorEffect!=='none'||!css.strokeWidth.endsWith('px')||css.strokeLinejoin==='arcs')return null;
    // getBBox() omits strokes. This bound includes square caps and projected miter joins.
    const limit=css.strokeLinejoin.startsWith('miter')?Number(css.strokeMiterlimit):1;
    pad=Number.parseFloat(css.strokeWidth)*Math.max(Math.SQRT2,limit)/2;
    if(!Number.isFinite(pad))return null;
  }
  return {box:[x-pad,y-pad,x+width+pad,y+height+pad],pad};
}

function controlHull(path) {
  const d=path.getAttribute('d');
  if(!d||/[Aa]/.test(d))return null;
  try{return pathSegments(d).flatMap(s=>[s.end,s.c1,s.c2,s.q].filter(Boolean));}
  catch{return null;}
}

// A native stroke or gradient must use the browser's original paint server.
// Its clip is in the parent's space, while the cage lives in the group.
function nativeLayer(svg,node,path,mesh,into,sampling,clipGroups){
  const ink=paintBounds(svg,path);
  if(!path.id)throw Error(sampledPaint+'，缺少局部采样所需的原件 ID');
  if(!ink)throw Error(sampledPaint+'，不能确定原件的绘制范围');
  const [x,y,r,b]=ink.box,points=[[x,y],[x,b],[r,y],[r,b]].map(p=>at(into,p));
  const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
  const box=[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
  const bounds={box,into,pad:ink.pad,hull:ink.blur?null:controlHull(path),islands:ink.islands};
  const local=relativeSpace(path.parentElement,node),back=invert(into),direct=bindSpringTransform(path);
  const affineWindow=materialAffineWindow(mesh,box),appearance=selectorAppearance(svg,path);
  const space=local.join(',');
  let tiles;
  return {
    blur:ink.blur,
    clear(){tiles?.clear();direct(null);},
    apply(matrices,vertices,report){
      const affine=affineWindow?.(matrices);
      if(affine){
        tiles?.clear();direct(affine===unit?null:mul(back,mul(affine,into)));return;
      }
      direct(null);
      tiles??=sampling({node:path,local,bounds,appearance,instances:[]});
      const job=tiles.apply(matrices,vertices);
      // 同一网格、同一实际父组和同一材料坐标变换才能共用三角裁剪。
      let groups=clipGroups.get(job.parent);
      if(!groups)clipGroups.set(job.parent,groups=new Map());
      let clips=groups.get(space);
      if(!clips)groups.set(space,clips=[]);
      report.sampledPaths++;
      return {parent:job.parent,paint(view,rect){
        job.paint(view,rect,clips);
        const faces=tiles.faceCount;
        report.sampledFaces+=faces;
        if(!report.heaviest||faces>report.heaviest.faces)report.heaviest={id:path.id,faces};
      }};
    }
  };
}

function visiblePaths(node){
  const paths=node.localName==='path'?[node]:[...node.querySelectorAll('path,'+shapeTags)];
  return paths.filter(p=>{
    for(let n=p;n!==node.parentElement;n=n.parentElement)if(getComputedStyle(n).display==='none')return false;
    return true;
  });
}

// Outlines have already written the unwarped d for this frame. Only those
// paths need fresh edge intersections. Preserve the original coarse mesh
// optimization when an edited path remains inside both cages.
function animatedPath(drawing,into,compile,getPlan){
  const fine=[],coarse=[];
  return ()=>{
    const d=drawing.path.getAttribute('d');
    if(d===drawing.d)return;
    const pieces=compile(d,into,fine),originalPieces=getPlan()?.compile(d,into,coarse);
    Object.assign(drawing,{d,pieces,originalPieces});
  };
}

export function makeLinkedPathSurface(svg,node,model,mesh,sampling,direct){
  const native=new Set(),source=[],layers=[],clipGroups=new WeakMap();
  let shapeCount=0,active=false,tiles,originalPlan,reason=controlOverlap(svg,node,model)??inspectPaint(svg,node,native);
  const moving=new Set((model.rig.outlines??[]).map(f=>svg.getElementById(f.target)).filter(p=>p&&node.contains(p)));
  if(!reason&&[...moving].some(p=>native.has(p)))reason='动态轮廓含描边或非实色材质';
  const refresh=[];
  const boundary=simpleDiskBoundary(mesh);
  const disk=(!reason||reason===sampledPaint)&&boundary(mesh.vertices);
  const affineOnPaint=disk&&direct&&!moving.size?materialAffineWindow(mesh,paintBounds(svg,node)?.box):null;
  if(!reason&&!disk)reason='静止材质网格需要单一无自交边界';
  if(!reason){
    const compile=materialPathCompiler(mesh);
    originalPlan=originalPathPlan(mesh);
    try{
      for(const path of visiblePaths(node)){
        const into=relativeSpace(node,path);
        if(native.has(path)){layers.push(nativeLayer(svg,node,path,mesh,into,sampling,clipGroups));continue;}
        const drawing=path.localName==='path'?{path,d:path.getAttribute('d')}:shapeDisplay(path);
        if(drawing.original)shapeCount++;
        const pieces=compile(drawing.d,into);
        let originalPieces;
        if(originalPlan){
          try{originalPieces=originalPlan.compile(drawing.d,into);}
          catch{originalPlan=null;}
        }
        const item={...drawing,pieces,originalPieces,back:invert(into)};
        if(moving.has(path))refresh.push(animatedPath(item,into,compile,()=>originalPlan));
        source.push(item);
      }
      if(!source.length&&layers.length)reason=sampledPaint;
    }catch(e){reason=e.message;}
  }
  const blurs=layers.filter(l=>l.blur).length;
  function restore(){
    if(!active)return;
    for(const {path,d,original} of source){
      if(original)path.replaceWith(original);
      else if(!moving.has(path))path.setAttribute('d',d);
    }
    for(const layer of layers)layer.clear();
    active=false;
  }
  let rendering={method:'source-affine'};
  return {
    get holder(){return tiles?.holder.isConnected?tiles.holder:node;},
    get rendering(){return rendering;},
    get faceCount(){return rendering.method==='svg-sampling'?tiles.faceCount:undefined;},
    apply(matrices,vertices,folds){
      const invalid=(!reason||affineOnPaint)&&(folds.length?'材质三角退化或翻折':!boundary(vertices)?'材质网格外边界相交':null);
      const affine=affineOnPaint&&!invalid&&affineOnPaint(matrices);
      if(affine){
        restore();tiles?.clear();direct(affine===unit?null:affine);
        rendering={method:'source-affine'};return;
      }
      let failure=reason||invalid;
      if(!failure&&refresh.length){
        try{for(const update of refresh)update();}
        catch(error){failure=error.message;}
      }
      if(failure){
        restore();tiles??=sampling();
        rendering={method:'svg-sampling',reason:failure};return tiles.apply(matrices,vertices);
      }
      tiles?.clear();
      let converted=0;
      const coarse=originalPlan?.project(matrices,vertices);
      for(const {path,d,original,pieces,originalPieces,back} of source){
        const drawn=drawMaterialPath(coarse?originalPieces:pieces,coarse??matrices,back);
        if(original&&drawn===d){path.replaceWith(original);continue;}
        path.setAttribute('d',drawn);
        if(original){original.replaceWith(path);converted++;}
      }
      active=true;rendering={method:'bezier-paths',paths:source.length};
      if(shapeCount)Object.assign(rendering,{shapes:shapeCount,converted});
      if(layers.length){
        Object.assign(rendering,{nativePaths:layers.length,sampledPaths:0,sampledFaces:0,reason:sampledPaint});
        if(blurs)Object.assign(rendering,{blurredPaths:blurs,reason:'局部保留原生高斯模糊'});
        return layers.map(layer=>layer.apply(matrices,vertices,rendering)).filter(Boolean);
      }
    },
    clear(){restore();tiles?.clear();rendering={method:'source-affine'};}
  };
}
