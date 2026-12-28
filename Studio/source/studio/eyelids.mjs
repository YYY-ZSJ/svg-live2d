import {eyeSpace} from './gaze.mjs';
import {apertureSamples} from './eye-fit.mjs';
import {elementPath} from './mesh-shape-path.mjs';
import {at,closedLidMatrix,invert,mix,mul,smooth,unit} from './geometry.mjs';
import {element,transform,wrap} from './svg-dom.mjs';

// Read the true lower boundary from the author's editable sclera. Rebuilt when the drawing changes.
function lowerBoundary(path) {
  const b=path.getBBox(), x0=Math.floor(b.x)-1,y0=Math.floor(b.y)-1;
  const canvas=document.createElement('canvas');
  canvas.width=Math.ceil(b.width)+4;canvas.height=Math.ceil(b.height)+4;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  ctx.translate(-x0,-y0);ctx.fill(new Path2D(elementPath(path)));
  const {data}=ctx.getImageData(0,0,canvas.width,canvas.height), pts=[];
  for(let x=0;x<canvas.width;x++) {
    for(let y=canvas.height-1;y>=0;y--) {
      if(data[(y*canvas.width+x)*4+3]>30) {pts.push([x+x0+.5,y+y0+1]);break;}
    }
  }
  if(pts.length<2) throw Error('眼白没有可用的开口');
  return pts;
}
function heightAt(pts,x) {
  let i=1;while(i<pts.length-1 && x>pts[i][0]) i++;
  const [a,b]=pts.slice(i-1,i+1);
  return mix(a[1],b[1],Math.max(0,Math.min(1,(x-a[0])/(b[0]-a[0]))));
}
const maximumLidPadding=2.5,openingSteps=128,edgeTolerance=.001;
export const ovalPadding=height=>Math.min(maximumLidPadding,height*.05);

// 椭圆的下缘有解析解。在小图元上也不先栅格化到整数像素。
function ovalGeometry(def,b){
  if(!(b.width>0&&b.height>0))throw Error('眼白没有可见尺寸 '+def.aperture);
  const closed=closedLidMatrix(def.closedAnchors),cy=b.y+b.height/2;
  const segments=openingSteps,spacing=b.width/segments;
  const columns=Array.from({length:segments+1},(_,i)=>{
    const x=b.x+spacing*i,t=2*i/segments-1,top=heightAt(def.restUpper,x);
    return [x,top,cy+b.height/2*Math.sqrt(1-t*t),at(closed,[x,top])[1]];
  });
  const lift=columns[segments/2][3]-b.y-b.height;
  return {closed,lift,columns,spacing,padding:ovalPadding(b.height)};
}
export function eyeGeometry(def,aperture){
  if(['ellipse','circle'].includes(aperture.localName))return ovalGeometry(def,aperture.getBBox());
  const lower=lowerBoundary(aperture),closed=closedLidMatrix(def.closedAnchors);
  const xMin=Math.min(lower[0][0],def.restUpper[0][0])-2,xMax=Math.max(lower.at(-1)[0],def.restUpper.at(-1)[0])+2;
  const columns=Array.from({length:Math.ceil(xMax-xMin)+1},(_,i)=>{
    const x=xMin+i, top=heightAt(def.restUpper,x);
    return [x,top,heightAt(lower,x),at(closed,[x,top])[1]];
  });
  const lift=columns[Math.floor(columns.length/2)][3]-lower[Math.floor(lower.length/2)][1];
  return {closed,lift,columns};
}

const lidPadding=(k,padding=maximumLidPadding)=>padding*(1-k);
export function lidProgress(k,padding){
  return {upperProgress:1-Math.pow(1-k,1.28),lowerProgress:k**2.05,pad:lidPadding(k,padding)};
}

export function lidState({closed,lift},k){
  const {upperProgress,lowerProgress}=lidProgress(k);
  const upperMatrix=unit.map((v,i)=>mix(v,closed[i],upperProgress));
  const lowerMatrix=[1,0,0,1,0,lift*lowerProgress],lowerOpacity=1-smooth((k-.35)/.61),browMatrix=[1,0,0,1,0,1.3*k];
  return {upperProgress,lowerProgress,upperMatrix,lowerMatrix,lowerOpacity,browMatrix};
}

function trackedColumns(def,aperture,geometry){
  let prior,columns;
  const tolerance=Math.min(def.fit?.tolerance??Infinity,edgeTolerance);
  return ()=>{
    const d=elementPath(aperture);
    if(prior===d)return columns;
    const slices=apertureSamples(d,tolerance,{steps:openingSteps,live:true});
    columns=slices.map(([x,t,b])=>[x,t,b,at(geometry.closed,[x,t])[1]]);
    prior=d;
    return columns;
  };
}

export function eyeMotion(def,aperture,geometry=eyeGeometry(def,aperture),live=false){
  const sample=live?trackedColumns(def,aperture,geometry):null;
  return k=>{
    const {upperProgress,lowerProgress,...state}=lidState(geometry,k);
    if(!k||k>=1)return {...state,d:k?'M0 0Z':null};
    const columns=sample?sample():geometry.columns;
    if(columns.length<2)return {...state,d:'M0 0Z'};
    const hi=[],lo=[],pad=lidPadding(k,geometry.padding);
    for(const [x,t,b,end] of columns) {
      const bottom=mix(b,end,lowerProgress)+pad;
      hi.push([x,Math.min(bottom,mix(t,end,upperProgress)-(live?0:pad))]);lo.push([x,bottom]);
    }
    const d='M'+hi.concat(lo.reverse()).map(p=>p[0]+','+p[1].toFixed(3)).join('L')+'Z';
    return {...state,d};
  };
}

export function bindEye(def, get, defs, id, wrapBound=wrap,live=false) {
  const aperture=get(def.aperture),m=def.members,motion=eyeMotion(def,aperture,eyeGeometry(def,aperture),live);
  const reference=aperture.getScreenCTM(),windows=new Map();
  const bind=ids=>ids.map(name=>{
    const el=wrapBound(get(name)),m=el.getScreenCTM().inverse().multiply(reference);
    const fromEye=[m.a,m.b,m.c,m.d,m.e,m.f];
    return {el,fromEye,toEye:invert(fromEye)};
  });
  const eyeball=bind([...m.white,...m.iris,...m.light]), upper=bind(m.upper), lowerLash=bind(m.lower), brow=bind(m.brow);
  // Only static recipients can safely share the same rest-space clip.
  for(const recipient of eyeball) {
    const key=live?recipient:recipient.fromEye.map(n=>+n.toFixed(9)).join(',');
    if(!windows.has(key)) {
      let clipId=id;
      for(let i=1;defs.ownerSVGElement.getElementById(clipId);i++)clipId=id+'-'+i;
      const clip=element('clipPath',{id:clipId,clipPathUnits:'userSpaceOnUse'}),path=element('path');
      transform(path,recipient.fromEye);clip.append(path);defs.append(clip);windows.set(key,{path,clipId});
    }
    recipient.clipId=windows.get(key).clipId;
  }
  const recipients=[...eyeball,...upper,...lowerLash,...brow];
  const inParent=(target,matrix)=>transform(target.el,target.fromEye?mul(target.fromEye,mul(matrix,target.toEye)):unit);
  let previous;
  return function draw(k) {
    if(k===previous&&(!live||!k))return;
    previous=k;
    if(live&&k){
      const basis=aperture.getScreenCTM();
      for(const target of recipients){
        target.fromEye=eyeSpace(target.el.parentElement,basis);
        if(target.fromEye)target.toEye=invert(target.fromEye);
      }
      for(const target of eyeball)transform(windows.get(target).path,target.fromEye??unit);
    }
    const {upperMatrix,lowerMatrix,lowerOpacity,browMatrix,d}=motion(k);
    for(const target of upper) inParent(target,upperMatrix);
    for(const target of lowerLash) {
      const el=target.el;
      inParent(target,lowerMatrix);
      if(k) el.setAttribute('opacity',lowerOpacity); else el.removeAttribute('opacity');
    }
    for(const target of brow) inParent(target,browMatrix);
    for(const {el,clipId} of eyeball) {
      if(k) el.setAttribute('clip-path','url(#'+clipId+')');else el.removeAttribute('clip-path');
    }
    if(!k) return;
    for(const [key,{path}] of windows)path.setAttribute('d',live&&!key.fromEye?'M0 0Z':d);
  };
}
