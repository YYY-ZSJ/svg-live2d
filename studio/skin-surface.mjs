import {at,invert,mul,unit} from './geometry.mjs';
import {element,transform} from './svg-dom.mjs';
import {signedArea} from './keyforms.mjs';
import {trianglePixelRuns,runPath} from './skin-pixel-ownership.mjs';
import {crossingHit} from './crossing-documents.mjs';

const near=(a,b)=>Math.abs(a-b)<=1e-7;
export const nearUnit=m=>m.every((n,i)=>near(n,unit[i]));
const frame=([a,b,c])=>[b[0]-a[0],b[1]-a[1],c[0]-a[0],c[1]-a[1],...a];
export const foldAreaTolerance=1e-8;
const edgeKey=(a,b)=>Math.min(a,b)+','+Math.max(a,b);
const pickRegions=new WeakMap();

// A <use> retargets pointer events to itself. Query its authored children in the winning
// triangle's actual transform so the browser also resolves strokes, clip paths and paint order.
function pickedChild(svg,instance,sourceId,point,index) {
  const source=svg.getElementById(sourceId);
  if(!source?.children.length)return sourceId;
  const sample=source.cloneNode(true);
  const selector='use[data-model-object]',pieces=source.querySelectorAll(selector);
  if(pieces.length)sample.querySelectorAll(selector).forEach((copy,i)=>{
    const region=pickRegions.get(pieces[i]);
    if(region)pickRegions.set(copy,{...region,piece:copy.closest('[data-model-triangle]')});
  });
  instance.after(sample);
  try{
    return paintedSource(svg,sample,svg.ownerDocument.elementsFromPoint(point.x,point.y),point,index,true)??sourceId;
  }finally{sample.remove();}
}

function paintedSource(svg,scope,hits,point,index,editChildren){
  for(const hit of hits){
    if(!scope.contains(hit))continue;
    const region=pickRegions.get(hit);
    if(!region){if(index.has(hit.id))return hit.id;continue;}
    const screen=region.piece.getScreenCTM();
    if(screen&&region.polygon.isPointInFill(point.matrixTransform(screen.inverse())))
      return editChildren?pickedChild(svg,hit,region.source,point,index):region.source;
  }
  return null;
}

// SVG masks affect paint, but SVG hit testing also returns transparent parts of masked copies.
export function pickedSource(svg,event,index,editChildren=false) {
  const target=crossingHit(svg,event);
  const crossed=target.getAttribute?.('data-studio-crossing-source');
  if(crossed&&index.has(crossed))return crossed;
  if(!pickRegions.has(target))return index.has(target.id)?target.id:null;
  const point=new DOMPoint(event.clientX,event.clientY);
  const hits=svg.ownerDocument.elementsFromPoint(point.x,point.y);
  const ordered=target===event.target?hits:[target,...hits.filter(n=>n!==target)];
  return paintedSource(svg,svg,ordered,point,index,editChildren);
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

export function cageMotion(mesh,posed) {
  const triangles=mesh.triangles.map(inds=>inds.map(i=>posed[i]));
  const folds=triangles.flatMap((t,i)=>signedArea(t)<=foldAreaTolerance?[i]:[]);
  const matrices=triangles.map((t,i)=>mul(frame(t),invert(frame(mesh.triangles[i].map(j=>mesh.vertices[j])))));
  const m=matrices[0];
  const affine=posed.every((p,i)=>at(m,mesh.vertices[i]).every((v,j)=>near(v,p[j])))?m:null;
  return {affine,matrices,folds};
}

// Each triangle samples the entire styled SVG object in its bind-space window.
// The authoring subtree and its paint servers remain live and unique in the DOM.
export function makeSkinSurface(node,mesh,local,defs,fresh,appearance,instances,continuousMaterial=false,pixelRatio,pixelPaths) {
  const holder=element('g',{id:fresh(),'data-model-surface':node.id}), tiles=element('g',{style:'isolation:isolate'});
  const hiddenSource=element('g',{display:'none'}), pieces=[];
  const localInverse=invert(local),perimeter=meshPerimeter(mesh.triangles);
  for (const t of mesh.triangles) {
    const clipId=fresh(),clip=element('mask',{id:clipId,'mask-type':'alpha',maskContentUnits:'userSpaceOnUse'});
    const polygon=element('polygon',{fill:'white','shape-rendering':'crispEdges'});
    const mask=continuousMaterial?element('path',{fill:'white','shape-rendering':'crispEdges'}):polygon;
    clip.append(mask);defs.append(clip);
    const piece=element('g',{mask:'url(#'+clipId+')','data-model-triangle':node.id}),mapping=element('g');
    const instance=element('use',{href:'#'+node.id,'data-model-object':node.id});
    mapping.append(instance);pickRegions.set(instance,{source:node.id,piece,polygon});
    const outer=t.map((v,i)=>perimeter.has(edgeKey(v,t[(i+1)%3])));
    piece.append(mapping);tiles.append(piece);pieces.push({mapping,polygon,mask,t,outer});
  }
  holder.append(hiddenSource,tiles);
  let lastMaskSpace;
  return {
    apply(matrices,vertices) {
      if (!holder.parentNode) {
        node.before(holder);hiddenSource.append(node);appearance.apply();instances.forEach(set=>set(holder.id));
      }
      // All neighbouring clips use the identical destination vertex, in one parent space.
      // Computing separate transformed rest clips can leave subpixel cracks between them.
      const coords=vertices.map(p=>at(local,p)),view=holder.parentElement.getScreenCTM(),screen=[view.a,view.b,view.c,view.d,view.e,view.f],back=invert(screen);
      const ratio=pixelRatio??node.ownerDocument.defaultView.devicePixelRatio;
      const pixels=continuousMaterial?mul([ratio,0,0,ratio,0,0],screen):null,fromPixels=pixels?invert(pixels):null;
      // With crossings the inner SVG reports the previous pose's ink bounds. Clip to the stable stage.
      const svg=defs.ownerSVGElement;
      const rect=continuousMaterial?(svg.ownerSVGElement??svg).getBoundingClientRect():null;
      const viewport=rect&&{left:Math.floor(rect.left*ratio),top:Math.floor(rect.top*ratio),right:Math.ceil(rect.right*ratio),bottom:Math.ceil(rect.bottom*ratio)};
      const maskSpace=fromPixels?.join(',');
      pieces.forEach((piece,i)=>{
        const {mapping,polygon,mask,t,outer}=piece;
        const boundary=coverageTriangle(t.map(j=>coords[j]),outer,screen,back,ratio);
        const outline=boundary.map(p=>p.join(',')).join(' ');
        if(outline!==piece.outline){polygon.setAttribute('points',outline);piece.outline=outline;}
        if(continuousMaterial){
          const device=boundary.map(p=>at(pixels,p));
          const key=[viewport.left,viewport.top,viewport.right,viewport.bottom,...device.flat()].join(',');
          if(key!==piece.device){
            let path=pixelPaths?.get(key);
            if(path===undefined){path=runPath(trianglePixelRuns(device,viewport));pixelPaths?.set(key,path);}
            if(path!==piece.path){mask.setAttribute('d',path);piece.path=path;}
            piece.device=key;
          }
          if(maskSpace!==lastMaskSpace)transform(mask,fromPixels);
        }
        transform(mapping,mul(local,mul(matrices[i],localInverse)));
      });
      lastMaskSpace=maskSpace;
    },
    clear() {
      if (!holder.parentNode) return;
      holder.replaceWith(node);appearance.clear();instances.forEach(set=>set(node.id));
    },
    holder
  };
}
