import {invert,mul} from './geometry.mjs';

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

function isolate(svg,include,exclude,clearClip) {
  const copy=svg.cloneNode(true),above=new Set();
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
        if(clearClip){copies[i].style.setProperty('clip-path','none','important');copies[i].style.setProperty('mask','none','important');}
        if(clearClip || !draw || exclude.some(n=>child.contains(n)))visit(child,copies[i],draw);
      }
    });
  }
  visit(svg,copy,include.includes(svg));return copy;
}

export async function sampleRgba(svg,back,grid,include,exclude=[],clearClip=false) {
  const scene=isolate(svg,include,exclude,clearClip),v=svg.viewBox.baseVal;
  for(const [k,n] of Object.entries({x:v.x,y:v.y,width:v.width,height:v.height,preserveAspectRatio:'none'}))scene.setAttribute(k,n);
  const outer=document.createElementNS(namespace,'svg');outer.setAttribute('width',grid.w);outer.setAttribute('height',grid.h);
  outer.setAttribute('preserveAspectRatio','none');outer.setAttribute('viewBox',[grid.x,grid.y,grid.w*grid.step,grid.h*grid.step].join(' '));
  const g=document.createElementNS(namespace,'g');g.setAttribute('transform',svgMatrix(relativeSpace(back,svg)));g.append(scene);outer.append(g);
  const img=new Image();img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(outer));
  await img.decode();const canvas=document.createElement('canvas');canvas.width=grid.w;canvas.height=grid.h;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0);
  return ctx.getImageData(0,0,grid.w,grid.h).data;
}

export async function sampleAlpha(svg,back,grid,include,exclude=[],clearClip=false) {
  if(!include.length)return new Uint8Array(grid.w*grid.h);
  const rgba=await sampleRgba(svg,back,grid,include,exclude,clearClip),alpha=new Uint8Array(grid.w*grid.h);
  for(let i=0;i<alpha.length;i++)alpha[i]=rgba[4*i+3];return alpha;
}
