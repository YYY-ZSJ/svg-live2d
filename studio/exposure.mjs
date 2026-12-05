import {mountDrawing} from './runtime.mjs';
import {sampleMotion} from './motion-runtime.mjs';
import {exposureGrid,classifyExposure,supportedPixels,traceExposure} from './exposure-grid.mjs';
import {foregroundNeighbors,visibleInstance,sampleAlpha,sampleRgba,hasLocalClip} from './exposure-render.mjs';
import {exposurePaint,patchFrame} from './exposure-paint.mjs';
import {exposureInput,exposureFingerprint} from './exposure-input.mjs';
import {indexTree} from './model.mjs';
import {applyDataChange,nodePath} from './change-data.mjs';
import {planExposure} from './exposure-commands.mjs';

function checkRule(model,r) {
  for(const k of ['id','front','back','material','evidence'])if(typeof r?.[k]!=='string'||!r[k].trim())throw Error('接触检查缺少 '+k);
  if(!/^[\p{L}_][\p{L}\p{N}_.:-]*$/u.test(r.id))throw Error('接触 ID 无效');
  if(!Array.isArray(r.times)||!r.times.length||r.times.some(t=>!Number.isFinite(t)||t<0||t>model.animation.duration))throw Error('请提供时间轴内需要检查的秒数');
}
const gap=(a,b)=>Math.max(...a.map((v,i)=>Math.abs(v-b[i])));

async function verifyRest(host,baseline,model,report,grid) {
  const draft=structuredClone(model),changes=planExposure(draft,indexTree(draft.source.svg),{op:'exposure.apply',candidate:report,note:'派生渲染比对'});
  for(const d of changes)applyDataChange(draft,d,'after');
  const check=mountDrawing(host,draft);check.draw(report.referencePose);
  const rgba=await sampleRgba(check.svg,check.svg.getElementById(report.rule.back),grid,[check.svg]);
  let changed=0,maxError=0;
  for(let i=0;i<rgba.length;i+=4){
    const error=Math.max(...[0,1,2,3].map(c=>Math.abs(rgba[i+c]-baseline[i+c])));
    if(error)changed++;maxError=Math.max(maxError,error);
  }
  return {changedPixels:changed,maxError};
}

export async function analyzeExposure(model,rule) {
  checkRule(model,rule);model=structuredClone(exposureInput(model));rule=structuredClone(rule);
  const grid=exposureGrid(rule),iframe=document.createElement('iframe');
  iframe.setAttribute('aria-hidden','true');iframe.style.cssText=`position:fixed;left:-100000px;top:0;width:${Math.ceil(model.view[2])}px;height:${Math.ceil(model.view[3])}px;opacity:0;pointer-events:none;border:0`;
  document.body.append(iframe);
  try {
    const doc=iframe.contentDocument;doc.body.style.cssText='margin:0;width:100vw;height:100vh';
    const drawing=mountDrawing(doc.body,model),{svg}=drawing,get=id=>{const el=svg.getElementById(id);if(!el)throw Error('接触对象不存在 '+id);return el;};
    const front=get(rule.front),back=get(rule.back),material=get(rule.material);
    if(back.localName!=='g'||material.localName!=='path'||!back.contains(material)||front.contains(back)||back.contains(front))throw Error('前后件须相互独立；后件组内需有指定材质路径');
    const rest={};for(const [id,p] of Object.entries(model.rig.parameters))rest[id]=p.default??Math.max(p.min,Math.min(0,p.max));
    Object.assign(rest,rule.rest??{});drawing.draw(rest);
    const sourceParent=nodePath(model,rule.material).slice(0,-1).reduce((v,key)=>v[key],model),parentId=sourceParent[1].id;
    if(!parentId)throw Error('材质的源父组需要稳定 ID');
    const parent=get(parentId),patchId=rule.id+'-completion',frame=patchFrame(back,material,parent);
    function inputs() {
      if(back.closest('[data-model-surface]')||material.closest('[data-model-surface]'))throw Error('非线性后件需要逐单元逆映射，此接触请改选仿射后件');
      const f=visibleInstance(front),later=foregroundNeighbors(svg,back);
      if(!later.some(s=>s===f||s.contains(f)))throw Error('采样姿态中的绘序与已确认的前后关系不符');
      const current=patchFrame(back,material,parent);
      if(gap(frame.backToMaterial,current.backToMaterial)>1e-4||gap(frame.materialToParent,current.materialToParent)>1e-4)throw Error('材质相对后件有独立变形，请单独分组后检查');
      return {f,later:later.filter(s=>s!==f)};
    }
    const {f}=inputs(), [restFront,restMaterial]=await Promise.all([sampleAlpha(svg,back,grid,[f]),sampleAlpha(svg,back,grid,[material])]);
    const union=new Uint8Array(grid.w*grid.h),samples=[];
    for(const time of [...new Set(rule.times)].sort((a,b)=>a-b)){
      drawing.draw(sampleMotion(model,time),{animation:true,time});const {f,later}=inputs();
      const arrays=await Promise.all([sampleAlpha(svg,back,grid,[f]),sampleAlpha(svg,back,grid,[back]),sampleAlpha(svg,back,grid,later,[f]),
        hasLocalClip(svg,back)?sampleAlpha(svg,back,grid,[back],[],true):null]);
      samples.push({time,...classifyExposure(grid,restFront,...arrays,union)});
    }
    const {mask,unsupported}=supportedPixels(grid,union,restMaterial,restFront);
    const traced=traceExposure(grid,mask,frame.backToMaterial),needed=union.reduce((a,b)=>a+b,0);
    const report={schema:1,sourceRevision:model.revision,sourceHash:model.source.sha256??null,inputSha256:exposureFingerprint(model),rule,referencePose:rest,
      samples,grid:{width:grid.w,height:grid.h,unitsPerPixel:grid.step},missingUnion:needed,unsupported,proposal:null};
    if(traced.d){
      drawing.draw(rest);let paint;
      try{paint=exposurePaint(svg,material,patchId);}catch(e){report.withheld=e.message;return report;}
      report.proposal={id:patchId,...traced,transform:frame.materialToParent,paint,inferred:true};
      const baseline=await sampleRgba(svg,back,grid,[svg]);report.restCheck=await verifyRest(doc.body,baseline,model,report,grid);
      if(report.restCheck.changedPixels){report.proposal=null;report.withheld='候选改变了采样区域的静止像素，请细化接触轮廓';}
    }
    return report;
  }finally{iframe.remove();}
}
