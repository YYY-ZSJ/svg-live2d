import {invert,mul} from './geometry.mjs';
import {element} from './svg-dom.mjs';
import {beforeGroupOpacity} from './exposure-composition.mjs';
import {copyRenderedStyles} from './vector-runtime-css.mjs';
import {inverseSurfaceMap,materialRegions} from './exposure-mesh.mjs';

const namespace='http://www.w3.org/2000/svg';
const resources=new Set(['defs','style','clipPath','mask','filter','linearGradient','radialGradient','pattern','marker','symbol','metadata','desc','title']);
const values=m=>[m.a,m.b,m.c,m.d,m.e,m.f];
export const relativeSpace=(to,from)=>mul(invert(values(to.getScreenCTM())),values(from.getScreenCTM()));
export const svgMatrix=m=>'matrix('+m.join(' ')+')';
export function visibleInstance(node) {
  const holder=node.closest('[data-model-surface]');
  if(holder && holder.getAttribute('data-model-surface')!==node.id)throw Error('需选中完整的非线性表面以检查前件 alpha');
  return holder??node;
}
export function viewOfBack(back,observation,grid) {
  const instance=visibleInstance(back),{meshes,folded}=observation.modeling,mesh=meshes[back.id];
  if(folded[back.id]?.length)throw Error('后件网格折叠，拒绝逆向推定补片');
  if(instance===back)return {instance,surface:null};
  if(!mesh?.surfaceMap)throw Error('找不到后件在此姿态的材料网格');
  const cells=inverseSurfaceMap(mesh.surfaceMap);
  return {instance,surface:{cells,regions:materialRegions(cells,grid)}};
}

export function foregroundNeighbors(svg,back) {
  const result=[];
  for(let n=back;n&&n!==svg;n=n.parentElement){
    for(let sib=n.nextElementSibling;sib;sib=sib.nextElementSibling)if(!resources.has(sib.localName))result.push(sib);
  }
  return result;
}

export function hasLocalClip(svg,target) {
  const nodes=[target,...target.querySelectorAll('*')];
  for(let p=target.parentElement;p&&p!==svg;p=p.parentElement)nodes.push(p);
  return nodes.some(n=>{const s=getComputedStyle(n);return s.clipPath!=='none'||(s.maskImage&&s.maskImage!=='none');});
}

function isolate(svg,include,exclude,clearClip,footprint,compositing) {
  const copy=svg.cloneNode(true),above=new Set();
  copyRenderedStyles(svg,copy);
  beforeGroupOpacity(copy,compositing);
  for(const id of footprint){
    const path=copy.getElementById(id);
    for(const [k,v] of [['fill','white'],['stroke','none'],['fill-opacity','1'],['opacity','1']])path.style.setProperty(k,v,'important');
  }
  for(const item of include)for(let n=item;n&&n!==svg;n=n.parentElement)above.add(n);
  function visit(src,dst,active) {
    const sources=[...src.children],copies=[...dst.children];
    sources.forEach((child,i)=>{
      if(resources.has(child.localName))return;
      const draw=active||include.includes(child),excluded=exclude.includes(child);
      if(excluded || (!draw&&!above.has(child))){
        // A hidden ancestor suppresses this instance while preserving the original ID for <use> and masks.
        const hide=document.createElementNS(namespace,'g');hide.setAttribute('display','none');copies[i].before(hide);hide.append(copies[i]);
      }else{
        if(clearClip && !child.hasAttribute('data-model-triangle')){copies[i].style.setProperty('clip-path','none','important');copies[i].style.setProperty('mask','none','important');}
        if(clearClip || !draw || exclude.some(n=>child.contains(n)))visit(child,copies[i],draw);
      }
    });
  }
  visit(svg,copy,include.includes(svg));return copy;
}

async function pixels(outer,width,height) {
  outer.setAttribute('width',width);outer.setAttribute('height',height);
  const img=new Image();img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(outer));
  await img.decode();const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0);
  return ctx.getImageData(0,0,width,height).data;
}

// Each viewport looks into the same live drawing through one triangle's exact inverse.
// Copying only the owner pixels avoids cracks from separately antialiased adjoining triangle edges.
async function materialPixels(scene,grid,surface) {
  const result=new Uint32Array(grid.w*grid.h),maxSide=2048;
  let id='studio-exposure-scene';while(scene.querySelector('#'+id))id+='-';
  const source=element('g',{id});source.append(scene);
  for(let first=0;first<surface.regions.length;){
    const outer=element('svg'),defs=element('defs'),placements=[];
    defs.append(source);outer.append(defs);
    let x=0,y=0,row=0,width=0;
    while(first<surface.regions.length){
      const r=surface.regions[first],w=r.width,h=r.height;
      if(x+w>maxSide){x=0;y+=row;row=0;}
      if(y+h>maxSide)break;
      const tile=element('svg',{x,y,width:w,height:h,preserveAspectRatio:'none',
        viewBox:[grid.x+r.left*grid.step,grid.y+r.top*grid.step,w*grid.step,h*grid.step].join(' ')});
      tile.append(element('use',{href:'#'+id,transform:svgMatrix(surface.cells[r.index].toMaterial)}));
      outer.append(tile);placements.push({x,y,r});width=Math.max(width,x+w);row=Math.max(row,h);x+=w;first++;
    }
    const image=await pixels(outer,width,Math.max(...placements.map(p=>p.y+p.r.height)));
    const colors=new Uint32Array(image.buffer,image.byteOffset,image.length/4);
    for(const {x,y,r} of placements)for(const i of r.ids){
      result[i]=colors[(y+Math.floor(i/grid.w)-r.top)*width+x+i%grid.w-r.left];
    }
  }
  return new Uint8ClampedArray(result.buffer);
}

function intoMaterial(scene,svg,back,grid,surface) {
  if(surface)return materialPixels(scene,grid,surface);
  const outer=element('svg',{preserveAspectRatio:'none',viewBox:[grid.x,grid.y,grid.w*grid.step,grid.h*grid.step].join(' ')});
  const g=element('g',{transform:svgMatrix(relativeSpace(back,svg))});g.append(scene);outer.append(g);
  return pixels(outer,grid.w,grid.h);
}

export async function sampleRgba(svg,back,grid,include,exclude=[],clearClip=false,surface=null,footprint=[],compositing=null) {
  const scene=isolate(svg,include,exclude,clearClip,footprint,compositing);
  return rasterScene(scene,svg,back,grid,surface);
}
export function rasterScene(scene,svg,back,grid,surface){
  const v=svg.viewBox.baseVal;
  for(const [k,n] of Object.entries({x:v.x,y:v.y,width:v.width,height:v.height,preserveAspectRatio:'none'}))scene.setAttribute(k,n);
  return intoMaterial(scene,svg,back,grid,surface);
}

export function sampleComposite(svg,back,grid,surface=null) {
  const stage=svg.ownerSVGElement;
  if(!stage)return sampleRgba(svg,back,grid,[svg],[],false,surface);
  const copy=stage.cloneNode(true),size=stage.getBoundingClientRect();
  copyRenderedStyles(stage,copy);copy.setAttribute('width',size.width);copy.setAttribute('height',size.height);
  const inSource=element('g',{transform:svgMatrix(relativeSpace(svg,stage))});inSource.append(copy);
  return intoMaterial(inSource,svg,back,grid,surface);
}

export async function sampleWithoutFront(svg,back,front,grid,surface) {
  const before=front.getAttribute('style');
  try{front.style.setProperty('display','none','important');return await sampleComposite(svg,back,grid,surface);}
  finally{if(before===null)front.removeAttribute('style');else front.setAttribute('style',before);}
}

export async function sampleAlpha(svg,back,grid,include,exclude=[],clearClip=false,surface=null,footprint=[],compositing=null) {
  if(!include.length)return new Uint8Array(grid.w*grid.h);
  const rgba=await sampleRgba(svg,back,grid,include,exclude,clearClip,surface,footprint,compositing),alpha=new Uint8Array(grid.w*grid.h);
  for(let i=0;i<alpha.length;i++)alpha[i]=rgba[4*i+3];return alpha;
}
