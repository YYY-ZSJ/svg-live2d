import {documentSession} from './model.mjs';
import {openExportFrame} from './export-frame.mjs';

function difference(left,right,width,height){
  let changed=0,x0=width,y0=height,x1=-1,y1=-1;
  for(let i=0;i<left.length;i+=4){
    const a=left[i+3],b=right[i+3];
    if(a===b&&[0,1,2].every(k=>Math.round(left[i+k]*a/255)===Math.round(right[i+k]*b/255)))continue;
    changed++;const x=i/4%width,y=Math.floor(i/4/width);
    x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);
  }
  return {changed,bounds:changed?[x0,y0,x1-x0+1,y1-y0+1]:null};
}
// Counterfactual: extend the same parameter with/without the proposed artwork at identical poses.
export async function forecastView(model,command,longSide=384){
  if(!Number.isInteger(longSide)||longSide<32||longSide>2048)throw Error('预报长边需为 32 至 2048 像素');
  if(command.op!=='view.apply')throw Error('请选择额外视角补片');
  const draft=documentSession(structuredClone(model));draft.dispatch(command);
  const withPatch=draft.model,r=withPatch.viewCorrections.at(-1),p=withPatch.rig.parameters[r.parameter];
  const old=structuredClone(model);
  old.rig.parameters[r.parameter]={...old.rig.parameters[r.parameter],min:p.min,max:p.max};
  const [, ,w,h]=model.view,width=Math.max(1,Math.round(w*longSide/Math.max(w,h))),height=Math.max(1,Math.round(h*longSide/Math.max(w,h)));
  const options={width,height},before=await openExportFrame(old,options);
  let after;
  try{
    after=await openExportFrame(withPatch,options);
    const samples=[],values=new Set([...r.baseRange,r.edge,(r.edge+r.limit)/2,r.limit]);
    let image;
    for(const value of values){
      const pose={...model.pose,[r.parameter]:value},a=await before.pixels(null,pose),b=await after.pixels(null,pose);
      const read=c=>c.getContext('2d').getImageData(0,0,width,height).data;
      samples.push({value,...difference(read(a),read(b),width,height)});
      if(value===r.limit)image=b.toDataURL('image/png');
    }
    return {revision:model.revision,referenceFingerprint:r.referenceFingerprint,size:[width,height],fit:r.fit,samples,image};
  }finally{before.close();after?.close();}
}
