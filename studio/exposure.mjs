import {mountDrawing} from './runtime.mjs';
import {sampleMotion} from './motion-runtime.mjs';
import {exposureGrid,classifyExposure,supportedPixels,traceExposure} from './exposure-grid.mjs';
import {foregroundNeighbors,visibleInstance,sampleAlpha,sampleRgba,hasLocalClip} from './exposure-render.mjs';
import {exposurePaint,patchFrame} from './exposure-paint.mjs';
import {exposureInput,exposureFingerprint} from './exposure-input.mjs';
import {indexTree} from './model.mjs';
import {applyDataChange,nodePath} from './change-data.mjs';
import {planExposure} from './exposure-commands.mjs';
import {inverseSurfaceMap,materialRegions} from './exposure-mesh.mjs';
import {bridgeMaterial} from './exposure-bridge.mjs';

function checkRule(model,r) {
  for(const k of ['id','front','back','material','evidence'])if(typeof r?.[k]!=='string'||!r[k].trim())throw Error('接触检查缺少 '+k);
  if(!/^[\p{L}_][\p{L}\p{N}_.:-]*$/u.test(r.id))throw Error('接触 ID 无效');
  if(!Array.isArray(r.times)||!r.times.length||r.times.some(t=>!Number.isFinite(t)||t<0||t>model.animation.duration))throw Error('请提供时间轴内需要检查的秒数');
  if(r.coverage!=null&&r.coverage!=='material-bridge')throw Error('显露材质检查方式无效');
}
const gap=(a,b)=>Math.max(...a.map((v,i)=>Math.abs(v-b[i])));
const materialStyle=path=>{
  const s=getComputedStyle(path);
  return {fill:s.fill,opacity:s.opacity,fillOpacity:s.fillOpacity};
};

function viewOfBack(back,observation,grid) {
  const instance=visibleInstance(back),{meshes,folded}=observation.modeling,mesh=meshes[back.id];
  if(folded[back.id]?.length)throw Error('后件网格折叠，拒绝逆向推定补片');
  if(instance===back)return {instance,surface:null};
  if(!mesh?.surfaceMap)throw Error('找不到后件在此姿态的材料网格');
  const cells=inverseSurfaceMap(mesh.surfaceMap);
  return {instance,surface:{cells,regions:materialRegions(cells,grid)}};
}

function siblingsOfMaterial(back,material) {
  const exclude=[];
  for(let n=material;n!==back;n=n.parentElement)for(const other of n.parentElement.children){
    if(other!==n&&!['defs','style','metadata'].includes(other.localName))exclude.push(other);
  }
  return exclude;
}

async function verifyRest(host,baseline,model,report,grid) {
  const draft=structuredClone(model),changes=planExposure(draft,indexTree(draft.source.svg),{op:'exposure.apply',candidate:report,note:'派生渲染比对'});
  for(const d of changes)applyDataChange(draft,d,'after');
  const check=mountDrawing(host,draft),back=check.svg.getElementById(report.rule.back);
  const {surface}=viewOfBack(back,check.draw(report.referencePose,{inspectGeometry:true}),grid);
  const rgba=await sampleRgba(check.svg,back,grid,[check.svg],[],false,surface);
  let changed=0,maxError=0;
  for(let i=0;i<rgba.length;i+=4){
    const error=Math.max(...[0,1,2,3].map(c=>Math.abs(rgba[i+c]-baseline[i+c])));
    if(error)changed++;maxError=Math.max(maxError,error);
  }
  return {changedPixels:changed,maxError};
}

export async function analyzeExposure(model,rule) {
  checkRule(model,rule);
  const bridge=rule.coverage==='material-bridge';
  const footprint=bridge?[rule.material,...(model.exposures??[]).filter(r=>r.rule.material===rule.material&&r.rule.back===rule.back).map(r=>r.id+'-completion')]:[];
  model=structuredClone(exposureInput(model));rule=structuredClone(rule);
  const grid=exposureGrid(rule),iframe=document.createElement('iframe');
  iframe.setAttribute('aria-hidden','true');iframe.style.cssText=`position:fixed;left:-100000px;top:0;width:${Math.ceil(model.view[2])}px;height:${Math.ceil(model.view[3])}px;opacity:0;pointer-events:none;border:0`;
  document.body.append(iframe);
  try {
    const doc=iframe.contentDocument;doc.body.style.cssText='margin:0;width:100vw;height:100vh';
    const drawing=mountDrawing(doc.body,model),{svg}=drawing,get=id=>{const el=svg.getElementById(id);if(!el)throw Error('接触对象不存在 '+id);return el;};
    const front=get(rule.front),back=get(rule.back),material=get(rule.material);
    if(back.localName!=='g'||material.localName!=='path'||!back.contains(material)||front.contains(back)||back.contains(front))throw Error('前后件须相互独立；后件组内需有指定材质路径');
    const siblings=siblingsOfMaterial(back,material);
    if(bridge&&siblings.some(n=>!footprint.includes(n.id)))throw Error('请将需延续的衣纹路径单独分组，再指定这个后件');
    if(bridge)for(let n=material;n;n=n.parentElement){
      const s=getComputedStyle(n);
      if(s.filter!=='none'||(n!==material&&Number(s.opacity)!==1))throw Error('带滤镜或祖先透明合成的衣料请先单独核实材质覆盖');
      if(n===svg)break;
    }
    const rest={};for(const [id,p] of Object.entries(model.rig.parameters))rest[id]=p.default??Math.max(p.min,Math.min(0,p.max));
    Object.assign(rest,rule.rest??{});const neutral=drawing.draw(rest,{inspectGeometry:true});
    const sourcePaint=materialStyle(material);
    const sourceParent=nodePath(model,rule.material).slice(0,-1).reduce((v,key)=>v[key],model),parentId=sourceParent[1].id;
    if(!parentId)throw Error('材质的源父组需要稳定 ID');
    const parent=get(parentId),patchId=rule.id+'-completion',frame=patchFrame(back,material,parent);
    function inputs(observation) {
      if(bridge){
        const paint=materialStyle(material);
        if(Object.keys(sourcePaint).some(k=>paint[k]!==sourcePaint[k]))throw Error('衣料路径的填色或透明度随姿态独立变化，请先统一其材质控制后再延续');
      }
      const {instance,surface}=viewOfBack(back,observation,grid),holder=material.closest('[data-model-surface]');
      if(holder && holder!==instance)throw Error('材质有独立网格，请选择同一运动后件内的材质');
      const f=visibleInstance(front),later=foregroundNeighbors(svg,instance);
      if(!later.some(s=>s===f||s.contains(f)))throw Error('采样姿态中的绘序与已确认的前后关系不符');
      const current=patchFrame(back,material,parent);
      if(gap(frame.backToMaterial,current.backToMaterial)>1e-4||gap(frame.materialToParent,current.materialToParent)>1e-4)throw Error('材质相对后件有独立变形，请单独分组后检查');
      return {f,instance,surface,later:later.filter(s=>s!==f)};
    }
    const initial=inputs(neutral), [restFront,restMaterial]=await Promise.all([sampleAlpha(svg,back,grid,[initial.f],[],false,initial.surface),
      sampleAlpha(svg,back,grid,[initial.instance],bridge?[]:siblings,false,initial.surface,footprint)]);
    const union=new Uint8Array(grid.w*grid.h),samples=[];
    for(const time of [...new Set(rule.times)].sort((a,b)=>a-b)){
      const state=drawing.draw(sampleMotion(model,time),{animation:true,time,inspectGeometry:true});
      const {f,later,instance,surface}=inputs(state);
      const alpha=(nodes,exclude=[],clearClip=false,paintIds=[])=>sampleAlpha(svg,back,grid,nodes,exclude,clearClip,surface,paintIds);
      const arrays=await Promise.all([alpha([f]),alpha([instance],[],false,footprint),alpha(later,[f]),hasLocalClip(svg,back)?alpha([instance],[],true,footprint):null]);
      samples.push({time,...classifyExposure(grid,restFront,...arrays,union),...(surface?{materialTriangles:surface.regions.length}:{})});
    }
    const solid=sourcePaint.opacity==='1'&&sourcePaint.fillOpacity==='1'&&/^rgb\([\d.]+,\s*[\d.]+,\s*[\d.]+\)$/.test(sourcePaint.fill);
    const {mask,unsupported}=bridge?bridgeMaterial(grid,union,restMaterial,restFront,solid):supportedPixels(grid,union,restMaterial,restFront);
    const traced=traceExposure(grid,mask,frame.backToMaterial),needed=union.reduce((a,b)=>a+b,0);
    const report={schema:1,sourceRevision:model.revision,sourceHash:model.source.sha256??null,inputSha256:exposureFingerprint(model),rule,referencePose:rest,
      samples,grid:{width:grid.w,height:grid.h,unitsPerPixel:grid.step},missingUnion:needed,unsupported,proposal:null};
    if(traced.d){
      drawing.draw(rest);let paint;
      try{paint=exposurePaint(svg,material,patchId,bridge);}catch(e){report.withheld=e.message;return report;}
      report.proposal={id:patchId,...traced,transform:frame.materialToParent,paint,inferred:true};
      const baseline=await sampleRgba(svg,back,grid,[svg],[],false,initial.surface);report.restCheck=await verifyRest(doc.body,baseline,model,report,grid);
      if(report.restCheck.changedPixels){report.proposal=null;report.withheld='候选改变了采样区域的静止像素，请细化接触轮廓';}
    }
    return report;
  }finally{iframe.remove();}
}
