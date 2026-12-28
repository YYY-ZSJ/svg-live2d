import {spineColor} from './interop-spine-tint.mjs';

const clamp=x=>Math.min(1,Math.max(0,x));
const linear=x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4;
const srgb=x=>x<=.0031308?12.92*x:1.055*x**(1/2.4)-.055;

// White and black tint are affine in sRGB. Studio's linear-light correction is
// not. Fit its endpoints against visible texels, with each endpoint in gamut.
function tones({data}){
  const counts=[0,1,2].map(()=>new Float64Array(256));
  for(let i=0;i<data.length;i+=4)if(data[i+3]){
    for(let k=0;k<3;k++)counts[k][data[i+k]]+=data[i+3];
  }
  return counts.map(row=>Array.from(row,(w,i)=>[i/255,w]).filter(([,w])=>w));
}

function endpoints(samples,transfer){
  let aa=0,bb=0,ab=0,ay=0,by=0;
  for(const [x,w] of samples){
    const a=1-x,y=transfer(x);
    aa+=w*a*a;bb+=w*x*x;ab+=w*a*x;ay+=w*a*y;by+=w*x*y;
  }
  const det=aa*bb-ab*ab;
  if(!samples.length)return [transfer(0),transfer(1)];
  if(samples.length===1)return [transfer(samples[0][0]),transfer(samples[0][0])];
  const black=(ay*bb-by*ab)/det,white=(by*aa-ay*ab)/det;
  if(black===clamp(black)&&white===clamp(white))return [black,white];
  const loss=([a,b])=>aa*a*a+bb*b*b+2*(ab*a*b-ay*a-by*b);
  return [0,1].flatMap(v=>[[v,clamp((by-v*ab)/bb)],[clamp((ay-v*ab)/aa),v]])
    .sort((a,b)=>loss(a)-loss(b))[0];
}

export function slotColors(part,filters,time){
  const dark=[],light=[];
  for(let k=0;k<3;k++){
    const transfer=value=>{
      for(const {tint,material} of filters){
        if(tint)value=clamp(value*tint[k]+tint[k+3]);
        if(material)value=srgb(clamp(linear(value)*material.multiply[k]+material.add[k]));
      }
      return value;
    };
    const corrected=filters.some(({material:m})=>m&&(m.multiply[k]!==1||m.add[k]!==0));
    if(!corrected){dark.push(transfer(0));light.push(transfer(1));continue;}
    part.tones??=tones(part.proof);
    const samples=part.tones[k],[a,b]=endpoints(samples,transfer);
    dark.push(a);light.push(b);
    for(const [x] of samples){
      const error=Math.abs(transfer(x)*255-((1-x)*Math.round(a*255)+x*Math.round(b*255)));
      if(error>(part.approximation?.error??0))part.approximation={time,error};
    }
  }
  return {light:spineColor(light),dark:spineColor(dark)};
}

export function sampleSlot(part,{modeling,materials},time){
  const filters=[];
  let alpha=1,hidden=false;
  for(const {id,node,opacity} of part.groups){
    const css=getComputedStyle(node);
    if(css.display==='none'||css.visibility==='hidden')hidden=true;
    if(opacity>0)alpha*=Number(css.opacity)/opacity;
    const tint=modeling.slotTints?.[id],material=materials[id];
    if(tint||material){
      filters.push({tint,material});
      alpha*=(tint?.[6]??1)*(material?.alpha??1);
    }
  }
  if(part.alpha.length&&part.hidden!==hidden){
    part.alpha.at(-1).curve='stepped';
    part.colors.at(-1).curve='stepped';
  }
  part.hidden=hidden;
  part.alpha.push({time,value:hidden?0:clamp(alpha)});
  part.colors.push({time,...(filters.length?slotColors(part,filters,time):{light:'ffffff',dark:'000000'})});
}

export function slotTimelines(part,slot){
  const {alpha,colors}=part,tracks={};
  if(alpha.some(k=>k.value!==1))tracks.alpha=alpha;
  const first=colors[0],two=colors.some(k=>k.dark!=='000000');
  if(two)slot.dark=first.dark;
  if(first.light!=='ffffff')slot.color=first.light+'ff';
  if(colors.some(k=>k.light!==first.light||k.dark!==first.dark)){
    if(two)tracks.rgb2=colors;
    else tracks.rgb=colors.map(({light,dark,...key})=>({...key,color:light}));
  }
  return tracks;
}
