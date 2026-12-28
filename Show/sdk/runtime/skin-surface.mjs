import {triangleFrame as frame,at,invert,mul,unit} from './geometry.mjs';
import {element,transform} from './svg-dom.mjs';
import {signedArea,triangleArea} from './keyforms.mjs';
import {trianglePixelRuns,runPath} from './skin-pixel-ownership.mjs';
import {disjointFill,isolateClippedPaint} from './skin-appearance.mjs';
import {paintRefinements} from './skin-refinement.mjs';
import {crossingHit} from './crossing-documents.mjs';

const near=(a,b)=>Math.abs(a-b)<=1e-7;
export const nearUnit=m=>m.every((n,i)=>near(n,unit[i]));
export const foldAreaTolerance=1e-8;
const edgeKey=(a,b)=>Math.min(a,b)+','+Math.max(a,b);
const pickRegions=new WeakMap(),surfaceClips=new WeakSet();

// Runtime clips are pooled between poses. Leave the live pool and all source
// definitions intact, but don't serialize a previous pose's unused triangles.
export function pruneSurfaceClips(svg,copy){
  const clips=svg.querySelectorAll('clipPath');
  if(!clips.length||svg.querySelector('style,[style*="clip-path" i]'))return;
  const used=new Set(Array.from(svg.querySelectorAll('[clip-path]'),node=>node.getAttribute('clip-path')));
  const cloned=copy.querySelectorAll('clipPath');
  for(const [i,clip] of clips.entries()){
    if(!surfaceClips.has(clip)||used.has('url(#'+clip.id+')'))continue;
    const defs=cloned[i].parentElement;
    cloned[i].remove();
    if(!defs.hasChildNodes()&&!defs.hasAttributes())defs.remove();
  }
}

// A <use> retargets pointer events to itself. Query its authored children in the winning
// triangle's actual transform so the browser also resolves strokes, clip paths and paint order.
function pickedChild(svg,instance,sourceId,point,index,parts) {
  const source=svg.getElementById(sourceId);
  if(!source?.children.length)return sourceId;
  const sample=source.cloneNode(true);
  if(parts){
    const originals=source.querySelectorAll('*');
    sample.querySelectorAll('*').forEach((copy,i)=>{
      const part=parts.get(originals[i]);
      if(part)parts.set(copy,part);
    });
  }
  const selector='use[data-model-object]',pieces=source.querySelectorAll(selector);
  if(pieces.length)sample.querySelectorAll(selector).forEach((copy,i)=>{
    const region=pickRegions.get(pieces[i]);
    if(region)pickRegions.set(copy,{...region,piece:copy.closest('[data-model-triangle]')});
  });
  instance.after(sample);
  try{
    return paintedSource(svg,sample,svg.ownerDocument.elementsFromPoint(point.x,point.y),point,index,true,parts)??sourceId;
  }finally{sample.remove();}
}

function paintedSource(svg,scope,hits,point,index,editChildren,parts){
  for(const hit of hits){
    if(!scope.contains(hit))continue;
    const region=pickRegions.get(hit);
    if(!region){
      if(index.has(hit.id))return hit.id;
      if(parts?.has(hit))return parts.get(hit);
      continue;
    }
    const screen=region.piece.getScreenCTM();
    if(!screen)continue;
    const local=point.matrixTransform(screen.inverse()),clip=region.path;
    const basis=clip.transform.baseVal.numberOfItems?clip.transform.baseVal.getItem(0).matrix:null;
    if(clip.isPointInFill(basis?local.matrixTransform(basis.inverse()):local))
      return editChildren?pickedChild(svg,hit,region.source,point,index,parts):region.source;
  }
  return null;
}

// Resolve the active instance before following references to source children.
export function pickedSource(svg,event,index,editChildren=false,parts) {
  const target=crossingHit(svg,event);
  const crossed=target.getAttribute?.('data-studio-crossing-source');
  if(crossed&&index.has(crossed))return crossed;
  if(!pickRegions.has(target))return index.has(target.id)?target.id:parts?.get(target)??null;
  const point=new DOMPoint(event.clientX,event.clientY);
  const hits=svg.ownerDocument.elementsFromPoint(point.x,point.y);
  const ordered=parts?[target]:target===event.target?hits:[target,...hits.filter(n=>n!==target)];
  return paintedSource(svg,svg,ordered,point,index,editChildren,parts);
}

function meshPerimeter(triangles) {
  const counts=new Map();
  for(const t of triangles)for(let i=0;i<3;i++){const k=edgeKey(t[i],t[(i+1)%3]);counts.set(k,(counts.get(k)??0)+1);}
  return new Set([...counts].filter(([,n])=>n===1).map(([key])=>key));
}
// A one-device-pixel apron on outer edges lets the authored silhouette provide its own antialias.
// Internal edges retain exactly one owner, including at vertices shared by three or more triangles.
function coverageTriangle(points,outer,screen,back,ratio) {
  if(!outer.some(Boolean))return points;
  const p=points.map(q=>at(screen,q)),orientation=Math.sign(signedArea(p))||1;
  const edges=p.map((a,j)=>{
    const b=p[(j+1)%3],x=b[0]-a[0],y=b[1]-a[1],l=Math.hypot(x,y);
    if(l<1e-7)return [0,0,0];
    const nx=y/l*orientation,ny=-x/l*orientation;
    return [nx,ny,nx*a[0]+ny*a[1]+(outer[j]?1/ratio:0)];
  });
  return p.map((q,i)=>{
    const [x,y,d]=edges[(i+2)%3],[u,v,e]=edges[i],det=x*v-y*u;
    return Math.abs(det)<1e-7?points[i]:at(back,[(d*v-y*e)/det,(x*e-d*u)/det]);
  });
}

export function cageBasis(mesh){
  return mesh.triangles.map(face=>invert(frame(face.map(i=>mesh.vertices[i]))));
}

export function cageMotion(mesh,posed,basis=cageBasis(mesh),needMappings=true) {
  const folds=[],matrices=needMappings?[]:null;
  let m;
  for(let i=0;i<mesh.triangles.length;i++){
    const face=mesh.triangles[i],a=posed[face[0]],b=posed[face[1]],c=posed[face[2]];
    if(triangleArea(a,b,c)<=foldAreaTolerance)folds.push(i);
    if(!i||needMappings){
      const mapping=mul(frame([a,b,c]),basis[i]);
      if(!i)m=mapping;
      if(needMappings)matrices.push(mapping);
    }
  }
  let affine=m;
  for(let i=0;i<posed.length;i++){
    const p=posed[i],q=mesh.vertices[i];
    if(!near(m[0]*q[0]+m[2]*q[1]+m[4],p[0])||!near(m[1]*q[0]+m[3]*q[1]+m[5],p[1])){
      affine=null;break;
    }
  }
  return {affine,matrices,folds};
}

function clipFaces(rows){
  const perimeter=meshPerimeter(rows.map(r=>r.t));
  return rows.map(({t,i})=>({t,i,outer:t.map((v,j)=>perimeter.has(edgeKey(v,t[(j+1)%3])))}));
}

// An inline SVG's layout CTM retains the fractional layout origin, but the
// painted origin is snapped in CSS pixels before the backing-store scale.
function pixelFrame(rect,ratio){
  const left=Math.round(rect.left),top=Math.round(rect.top);
  const viewport={left:Math.floor(left*ratio),top:Math.floor(top*ratio),
    right:Math.ceil((left+rect.width)*ratio),bottom:Math.ceil((top+rect.height)*ratio)};
  return {viewport,matrix:[ratio,0,0,ratio,(left-rect.left)*ratio,(top-rect.top)*ratio]};
}

// Test the projected paint box against the actual device clip, including its
// outer apron. Keep an extra pixel for the antialias filter even when zoomed out.
function outsideBox([x,y,r,b],m,triangle,guard){
  for(let j=0;j<2;j++){
    const u=m[j],v=m[j+2],offset=m[j+4];
    const lo=u*(u<0?r:x)+v*(v<0?b:y)+offset;
    const hi=u*(u<0?x:r)+v*(v<0?y:b)+offset;
    if(triangle.every(p=>p[j]<lo-guard)||triangle.every(p=>p[j]>hi+guard))return true;
  }
  return false;
}

function missesPaint(bounds,m,triangle){
  if(outsideBox(bounds.box,m,triangle,1))return true;
  if(bounds.islands){
    const local=mul(m,bounds.into);
    // Reserve an extra pixel each for blur downsampling and reconstruction.
    return bounds.islands.every(box=>outsideBox(box,local,triangle,3));
  }
  if(!bounds.hull?.length)return false;
  // 线段、贝塞尔轮廓与其填充都在控点凸包内。仅在整片笔触含描边、锐角和设备像素外扩后
  // 仍完全位于三角形任一边的外部时跳过。椭圆弧及未知命令只用原始边界框。
  const map=mul(m,bounds.into),sign=Math.sign(signedArea(triangle));
  for(let i=0;i<3;i++){
    const p=triangle[i],q=triangle[(i+1)%3];
    const nx=(p[1]-q[1])*sign,ny=(q[0]-p[0])*sign;
    const u=nx*map[0]+ny*map[1],v=nx*map[2]+ny*map[3];
    const edge=nx*(p[0]-map[4])+ny*(p[1]-map[5])-
      Math.abs(nx)-Math.abs(ny)-bounds.pad*(Math.abs(u)+Math.abs(v));
    if(bounds.hull.every(a=>a[0]*u+a[1]*v<edge))return true;
  }
  return false;
}

// Each tile references the original painted object. Live styles and gradients remain unique.
export function makeSkinSurface(node,mesh,local,defs,fresh,appearance,instances,pixelRatio,pixelPaths,bounds) {
  const holder=element('g',{id:fresh(),'data-model-surface':node.id}), tiles=element('g',{style:'isolation:isolate'});
  const hiddenSource=element('g',{display:'none'}), pieces=[];
  const localInverse=invert(local),merge=paintRefinements(mesh),islands=disjointFill(node,defs,fresh);
  const full=clipFaces(mesh.triangles.map((t,i)=>({t,i}))),compact=merge&&clipFaces(merge.faces);
  function newClip() {
    const clipId=fresh(),clip=element('clipPath',{id:clipId,clipPathUnits:'userSpaceOnUse'});
    const path=element('path',{'shape-rendering':'crispEdges'});
    surfaceClips.add(clip);clip.append(path);defs.append(clip);
    return {url:'url(#'+clipId+')',path};
  }
  function addPiece(clip) {
    const piece=element('g',{'clip-path':clip.url,'data-model-triangle':node.id}),mapping=element('g');
    const instance=element('use',{href:'#'+(islands?.id??node.id),'data-model-object':node.id});
    const region={source:node.id,piece,path:clip.path};
    mapping.append(instance);pickRegions.set(instance,region);
    piece.append(mapping);pieces.push({node:piece,mapping,clip,region});
  }
  isolateClippedPaint(node,holder,defs,fresh);
  holder.append(hiddenSource);
  let lastCount=0;
  function paint(matrices,vertices,view,rect,shared){
    islands?.sync();
    // All neighbouring clips use the identical destination vertex, in one parent space.
    // Computing separate transformed rest clips can leave subpixel cracks between them.
    const coords=vertices.map(p=>at(local,p)),screen=[view.a,view.b,view.c,view.d,view.e,view.f],back=invert(screen);
    const ratio=pixelRatio??node.ownerDocument.defaultView.devicePixelRatio;
    const {viewport,matrix}=pixelFrame(rect,ratio);
    const pixels=mul(matrix,screen),fromPixels=invert(pixels);
    const space=fromPixels.join(',');
    const faces=merge?.applies(vertices)?compact:full;
    let count=0;
    const localPixels=bounds&&mul(pixels,local);
    for(const {t,i,outer} of faces){
      const device=coverageTriangle(t.map(j=>coords[j]),outer,screen,back,ratio).map(p=>at(pixels,p));
      if(bounds&&missesPaint(bounds,mul(localPixels,matrices[i]),device))continue;
      const source=shared&&(shared[i]??=newClip());
      if(count===pieces.length)addPiece(source??newClip());
      const piece=pieces[count++];
      if(source&&piece.clip!==source){
        // 片段剔除可能使同一槽位在下一帧换到别的面。命中测试同步换用对应裁剪。
        piece.clip=source;piece.region.path=source.path;
        piece.node.setAttribute('clip-path',source.url);
      }
      const {mapping,clip}=piece,{path}=clip;
      if(!piece.node.parentNode)tiles.append(piece.node);
      const key=[viewport.left,viewport.top,viewport.right,viewport.bottom,...device[0],...device[1],...device[2]].join(',');
      if(key!==clip.device){
        let d=pixelPaths?.get(key);
        if(d===undefined){d=runPath(trianglePixelRuns(device,viewport));pixelPaths?.set(key,d);}
        if(d!==clip.d){path.setAttribute('d',d);clip.d=d;}
        clip.device=key;
      }
      if(space!==clip.space){transform(path,fromPixels);clip.space=space;}
      transform(mapping,mul(local,mul(matrices[i],localInverse)));
    }
    for(let j=count;j<lastCount;j++)pieces[j].node.remove();
    lastCount=count;
    if(!tiles.parentNode)holder.append(tiles);
  }
  return {
    apply(matrices,vertices) {
      if (!holder.parentNode) {
        node.before(holder);hiddenSource.append(node);appearance.apply();instances.forEach(set=>set(holder.id));
      }
      return {parent:holder.parentElement,paint:(view,rect,shared)=>paint(matrices,vertices,view,rect,shared)};
    },
    clear() {
      if (!holder.parentNode) return;
      holder.replaceWith(node);tiles.remove();appearance.clear();instances.forEach(set=>set(node.id));
    },
    get faceCount(){return lastCount;},
    holder
  };
}

// Read the layout once after all parent transforms are in place. Interleaving this
// with path writes forces a full SVG layout for each independently moving mesh.
export function paintSurfaces(svg,jobs){
  if(!jobs.length)return;
  const spaces=new Map();
  for(const {parent} of jobs)if(!spaces.has(parent))spaces.set(parent,parent.getScreenCTM());
  // Inner crossing SVGs can report the previous pose's ink bounds.
  const rect=(svg.ownerSVGElement??svg).getBoundingClientRect();
  for(const job of jobs)job.paint(spaces.get(job.parent),rect);
}
