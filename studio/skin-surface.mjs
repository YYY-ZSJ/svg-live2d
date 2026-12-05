import {at,invert,mul,unit} from './geometry.mjs';
import {element,transform} from './svg-dom.mjs';
import {signedArea} from './keyforms.mjs';

const near=(a,b)=>Math.abs(a-b)<=1e-7;
export const nearUnit=m=>m.every((n,i)=>near(n,unit[i]));
const frame=([a,b,c])=>[b[0]-a[0],b[1]-a[1],c[0]-a[0],c[1]-a[1],...a];
const areaTolerance=1e-8;

export function cageMotion(mesh,posed) {
  const triangles=mesh.triangles.map(inds=>inds.map(i=>posed[i]));
  const folds=triangles.flatMap((t,i)=>signedArea(t)<=areaTolerance?[i]:[]);
  const matrices=triangles.map((t,i)=>mul(frame(t),invert(frame(mesh.triangles[i].map(j=>mesh.vertices[j])))));
  const m=matrices[0];
  const affine=posed.every((p,i)=>at(m,mesh.vertices[i]).every((v,j)=>near(v,p[j])))?m:null;
  return {affine,matrices,folds};
}

// Each triangle samples the entire styled SVG object in its bind-space window.
// The authoring subtree and its paint servers remain live and unique in the DOM.
export function makeSkinSurface(node,mesh,local,defs,fresh,appearance,instances) {
  const holder=element('g',{id:fresh(),'data-model-surface':node.id}), tiles=element('g',{style:'isolation:isolate'});
  const hiddenSource=element('g',{display:'none'}), pieces=[];
  const localInverse=invert(local);
  for (const t of mesh.triangles) {
    const clipId=fresh(),clip=element('clipPath',{id:clipId,clipPathUnits:'userSpaceOnUse'});
    const points=t.map(i=>at(local,mesh.vertices[i]).join(',')).join(' ');
    clip.append(element('polygon',{points,'shape-rendering':'crispEdges'}));defs.append(clip);
    const piece=element('g',{style:'mix-blend-mode:plus-lighter'}),window=element('g',{'clip-path':'url(#'+clipId+')'});
    window.append(element('use',{href:'#'+node.id,'data-model-object':node.id}));
    piece.append(window);tiles.append(piece);pieces.push(piece);
  }
  holder.append(hiddenSource,tiles);
  return {
    apply(matrices) {
      if (!holder.parentNode) {
        node.before(holder);hiddenSource.append(node);appearance.apply();instances.forEach(set=>set(holder.id));
      }
      pieces.forEach((el,i)=>transform(el,mul(local,mul(matrices[i],localInverse))));
    },
    clear() {
      if (!holder.parentNode) return;
      holder.replaceWith(node);appearance.clear();instances.forEach(set=>set(node.id));
    },
    holder
  };
}
