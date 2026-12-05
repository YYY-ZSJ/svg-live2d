import {indexTree} from './model.mjs';
import {applyDataChange} from './change-data.mjs';
import {planExposure} from './exposure-commands.mjs';
import {openExportFrame} from './export-frame.mjs';
import {sampleRgba,viewOfBack} from './exposure-render.mjs';

function pixelDelta(a,b) {
  let changedPixels=0,maxError=0;
  for(let i=0;i<a.length;i+=4){
    const error=Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]),Math.abs(a[i+3]-b[i+3]));
    if(error)changedPixels++;maxError=Math.max(maxError,error);
  }
  return {changedPixels,maxError};
}

export async function wholeNeutral(model,pose) {
  const [, ,w,h]=model.view,scale=Math.min(1,1024/Math.max(w,h));
  const width=Math.max(1,Math.round(w*scale)),height=Math.max(1,Math.round(h*scale));
  const view=await openExportFrame(model,{width,height,readPixels:true});
  try{
    const canvas=await view.pixels(null,pose);
    return {width,height,rgba:canvas.getContext('2d').getImageData(0,0,width,height).data};
  }finally{view.close();}
}

export function exposureDraft(model,report) {
  const draft=structuredClone(model),changes=planExposure(draft,indexTree(draft.source.svg),{op:'exposure.apply',candidate:report,note:'派生渲染比对'});
  for(const d of changes)applyDataChange(draft,d,'after');
  return draft;
}

export async function verifyRest(baseline,model,report,grid,whole) {
  const draft=exposureDraft(model,report),check=await openExportFrame(draft,{});
  let result;
  try{
    const back=check.svg.getElementById(report.rule.back),{surface}=viewOfBack(back,check.render(null,report.referencePose,true),grid);
    const rgba=await sampleRgba(check.svg,back,grid,[check.svg],[],false,surface);
    result={restCheck:pixelDelta(rgba,baseline)};
  }finally{check.close();}
  if(whole){
    const next=await wholeNeutral(draft,report.referencePose);
    result.fullRestCheck={width:next.width,height:next.height,...pixelDelta(next.rgba,whole.rgba)};
  }
  return result;
}
