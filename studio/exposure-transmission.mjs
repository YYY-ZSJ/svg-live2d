import {openExportFrame} from './export-frame.mjs';
import {sampleRgba,viewOfBack} from './exposure-render.mjs';

// The display metric is an 8-bit premultiplied channel difference. Hidden RGB cannot count as evidence.
const colorThreshold=8;
function colorDelta(a,b,i){
  const aa=a[i+3],ba=b[i+3];
  let d=Math.abs(aa-ba);
  for(let k=0;k<3;k++)d=Math.max(d,Math.abs(Math.round(a[i+k]*aa/255)-Math.round(b[i+k]*ba/255)));
  return d;
}

export async function transmittedMaterial(draft,grid,report,direct,readSource) {
  const frame=await openExportFrame(draft,{}),back=frame.svg.getElementById(report.rule.back);
  const witnessed=direct.slice(),eligible=new Uint8Array(direct.length);
  let peakDelta=0,additionalCells=0;
  const poses=[];
  try{
    for(const {time,translucentGaps} of report.samples){
      if(!translucentGaps)continue;
      eligible.fill(0);
      const before=await readSource(time,eligible);
      const {surface}=viewOfBack(back,frame.render(time,null,true),grid);
      const after=await sampleRgba(frame.svg,back,grid,[frame.svg],[],false,surface);
      let changed=0,peak=0;
      for(let i=0;i<eligible.length;i++){
        if(!eligible[i]||direct[i])continue;
        const delta=colorDelta(before,after,4*i);peak=Math.max(peak,delta);
        if(delta<=colorThreshold)continue;
        changed++;if(!witnessed[i]){witnessed[i]=1;additionalCells++;}
      }
      poses.push({time,cellsOverThreshold:changed,peakDelta:peak});peakDelta=Math.max(peak,peakDelta);
    }
  }finally{frame.close();}
  return {witnessed,evidence:{threshold:colorThreshold,metric:'premultiplied-rgba-max',peakDelta,additionalCells,poses}};
}
