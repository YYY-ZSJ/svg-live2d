import {openExportFrame} from './export-frame.mjs';
import {sampleComposite,sampleWithoutFront,visibleInstance,viewOfBack} from './exposure-render.mjs';

// The display metric is an 8-bit premultiplied channel difference. Hidden RGB cannot count as evidence.
const colorThreshold=8;
function colorDelta(a,b,i){
  const aa=a[i+3],ba=b[i+3];
  let d=Math.abs(aa-ba);
  for(let k=0;k<3;k++)d=Math.max(d,Math.abs(Math.round(a[i+k]*aa/255)-Math.round(b[i+k]*ba/255)));
  return d;
}

export async function transmittedMaterial(draft,grid,report,direct,readSource,sourceWithoutFront) {
  const frame=await openExportFrame(draft,{}),back=frame.svg.getElementById(report.rule.back);
  const witnessed=direct.slice(),eligible=new Uint8Array(direct.length);
  let peakDelta=0,additionalCells=0;
  const poses=[];
  try{
    let neutralGaps;
    if(sourceWithoutFront){
      const {surface}=viewOfBack(back,frame.render(null,report.referencePose,true),grid),front=visibleInstance(frame.svg.getElementById(report.rule.front));
      const [before,after]=await Promise.all([sourceWithoutFront(),sampleWithoutFront(frame.svg,back,front,grid,surface)]);
      neutralGaps=direct.map((_,i)=>Number(colorDelta(before,after,4*i)>colorThreshold));
    }
    let unattributed;
    if(neutralGaps)unattributed=new Uint8Array(direct.length);
    for(const sample of report.samples){
      const {time,pose,name,translucentGaps,orderCandidates}=sample;
      if(!translucentGaps&&!orderCandidates)continue;
      eligible.fill(0);
      const before=await readSource(sample,eligible);
      const {surface}=viewOfBack(back,frame.render(time,pose,true),grid);
      const after=await sampleComposite(frame.svg,back,grid,surface);
      let changed=0,peak=0;
      for(let i=0;i<eligible.length;i++){
        if(!eligible[i]||direct[i])continue;
        const delta=colorDelta(before,after,4*i);peak=Math.max(peak,delta);
        if(delta<=colorThreshold)continue;
        if(orderCandidates&&!neutralGaps[i]){unattributed[i]=1;continue;}
        changed++;if(!witnessed[i]){witnessed[i]=1;additionalCells++;}
      }
      poses.push({...(pose?{name}:{time}),cellsOverThreshold:changed,peakDelta:peak});peakDelta=Math.max(peak,peakDelta);
    }
    const evidence={threshold:colorThreshold,metric:'premultiplied-rgba-max',peakDelta,additionalCells,poses};
    if(unattributed){
      evidence.defaultFrontRemoval=true;
      evidence.unattributedCells=unattributed.reduce((n,v,i)=>n+(!witnessed[i]?v:0),0);
    }
    return {witnessed,evidence};
  }finally{frame.close();}
}
