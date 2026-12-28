import {openExportFrame} from './export-frame.mjs';
import {importDrawing} from './svg-dom.mjs';
import {nativeProbe} from './structure-native-probe.mjs';

// Same bit planes and 1/16 uncertainty margin as vision_capture.dominant_ids.
// Keep this unposed copy separate from selection tints and animation transforms.
const midpoint=127.5,margin=16,ambiguous=1<<24;
function readPlane(codes,rgba,shift){
  for(let i=0,p=0;i<codes.length;i++,p+=4){
    if(codes[i]===ambiguous)continue;
    const opacity=rgba[p+3]/255;
    for(let c=0;c<3;c++){
      const v=rgba[p+c]*opacity;
      if(Math.abs(v-midpoint)<margin){codes[i]=ambiguous;break;}
      if(v>midpoint)codes[i]|=1<<(shift+c);
    }
  }
}

function restFrame(host,{source,view,resources}){
  const svg=importDrawing(host,source.svg,view,resources);
  svg.setAttribute('preserveAspectRatio','none');
  return {svg,frame:svg,draw(){}};
}

export async function samplePaints(model,{signal,maxSide=640}={}){
  signal?.throwIfAborted();
  const view=model.view;
  const length=v=>Math.max(1,Math.round(maxSide*v/Math.max(view[2],view[3])));
  const width=length(view[2]),height=length(view[3]);
  const frame=await openExportFrame(model,{width,height,readPixels:true,rasterizer:'tiled'},null,null,restFrame);
  try{
    const {entries,tools}=nativeProbe(frame.svg);
    const byCode=new Map(entries.map(entry=>[entry.code,entry]));
    const codes=new Uint32Array(width*height);
    for(let shift=0;shift<24;shift+=3){
      signal?.throwIfAborted();tools.plane(shift);
      const canvas=await frame.pixels();
      readPlane(codes,canvas.getContext('2d').getImageData(0,0,width,height).data,shift);
    }
    for(let i=0;i<codes.length;i++)if(!byCode.has(codes[i]))codes[i]=0;
    return {view,width,height,codes,byCode};
  }finally{frame.close();}
}
