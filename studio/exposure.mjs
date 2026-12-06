import {mountDrawing} from './runtime.mjs';
import {sampleAuthoredMotion} from './motion-runtime.mjs';
import {exposureGrid,classifyExposure,orderCandidates,supportedPixels,traceExposure} from './exposure-grid.mjs';
import {foregroundNeighbors,visibleInstance,viewOfBack,sampleAlpha,sampleComposite,sampleWithoutFront,hasLocalClip,relativeSpace} from './exposure-render.mjs';
import {exposurePaint,patchFrame} from './exposure-paint.mjs';
import {exposureInput,exposureFingerprint,reusedExposureMaterial,contactOrderRules} from './exposure-input.mjs';
import {indexTree} from './model.mjs';
import {nodePath} from './change-data.mjs';
import {bridgeMaterial} from './exposure-bridge.mjs';
import {nativeContour} from './exposure-contour-dom.mjs';
import {wholeNeutral,exposureDraft,verifyRest} from './exposure-verification.mjs';
import {groupCoverage} from './exposure-composition.mjs';
import {transmittedMaterial} from './exposure-transmission.mjs';

function checkRule(model,r) {
  for(const k of ['id','front','back','material','evidence'])if(typeof r?.[k]!=='string'||!r[k].trim())throw Error('接触检查缺少 '+k);
  if(!/^[\p{L}_][\p{L}\p{N}_.:-]*$/u.test(r.id))throw Error('接触 ID 无效');
  if(!Array.isArray(r.times)||!r.times.length||r.times.some(t=>!Number.isFinite(t)||t<0||t>model.animation.duration))throw Error('请提供时间轴内需要检查的秒数');
  if(r.coverage!=null&&!['material-bridge','material-contour'].includes(r.coverage))throw Error('显露材质检查方式无效');
  if(r.contourMode!=null&&(r.coverage!=='material-contour'||!['adaptive','unsplit','corner','source-span'].includes(r.contourMode)))throw Error('衣纹轮廓模式无效');
  if(r.contourMode==='corner'&&r.outline)throw Error('折角的独立描边需要单独确认');
  if(r.contourMode==='source-span'&&r.outline)throw Error('恢复完整曲段时，独立描边需要另外确认');
  if(r.paintFrame!=null&&(r.coverage!=='material-contour'||r.paintFrame!=='keep-visible'))throw Error('材质参考方式无效');
  if(r.outline!=null&&(r.coverage!=='material-contour'||typeof r.outline!=='string'||!r.outline.trim()||r.outline===r.material))throw Error('共同描边需要独立的已确认源对象');
}
const gap=(a,b)=>Math.max(...a.map((v,i)=>Math.abs(v-b[i])));
const materialStyle=(path,contour)=>{
  const s=getComputedStyle(path);
  const fill={fill:s.fill,opacity:s.opacity,fillOpacity:s.fillOpacity};
  if(!contour)return fill;
  return {...fill,stroke:s.stroke,...s.stroke!=='none'&&{strokeWidth:s.strokeWidth,strokeOpacity:s.strokeOpacity,
    strokeDasharray:s.strokeDasharray,strokeLinejoin:s.strokeLinejoin,strokeLinecap:s.strokeLinecap,strokeMiterlimit:s.strokeMiterlimit,
    vectorEffect:s.vectorEffect},markerStart:s.markerStart,markerMid:s.markerMid,markerEnd:s.markerEnd};
};

function siblingsOfMaterial(back,material) {
  const exclude=[];
  for(let n=material;n!==back;n=n.parentElement)for(const other of n.parentElement.children){
    if(other!==n&&!['defs','style','metadata'].includes(other.localName))exclude.push(other);
  }
  return exclude;
}

export async function analyzeExposure(model,rule) {
  checkRule(model,rule);
  const contour=rule.coverage==='material-contour',bridge=contour||rule.coverage==='material-bridge';
  const footprint=bridge?[rule.material,...(model.exposures??[]).filter(r=>!r.contour&&r.rule.material===rule.material&&r.rule.back===rule.back).map(r=>r.id+'-completion')]:[];
  model=structuredClone(exposureInput(model));rule=structuredClone(rule);
  const grid=exposureGrid(rule),iframe=document.createElement('iframe');
  iframe.setAttribute('aria-hidden','true');iframe.style.cssText=`position:fixed;left:-100000px;top:0;width:${Math.ceil(model.view[2])}px;height:${Math.ceil(model.view[3])}px;opacity:0;pointer-events:none;border:0`;
  document.body.append(iframe);
  try {
    const doc=iframe.contentDocument;doc.body.style.cssText='margin:0;width:100vw;height:100vh';
    const drawing=mountDrawing(doc.body,model),{svg}=drawing,get=id=>{const el=svg.getElementById(id);if(!el)throw Error('接触对象不存在 '+id);return el;};
    const front=get(rule.front),back=get(rule.back),material=get(rule.material),outline=rule.outline?get(rule.outline):null;
    if(outline&&(outline.localName!=='path'||front.contains(outline)))throw Error('请选属于后件表面的独立描边路径');
    if(back.localName!=='g'||material.localName!=='path'||!back.contains(material)||front.contains(back)||back.contains(front))throw Error('前后件须相互独立；后件组内需有指定材质路径');
    const siblings=siblingsOfMaterial(back,material);
    if(bridge&&siblings.some(n=>n!==outline&&!footprint.includes(n.id)))throw Error('请将需延续的衣纹路径单独分组，再指定这个后件');
    const omitOutline=outline&&back.contains(outline)?[outline]:[];
    if(bridge&&!contour)for(let n=material;n;n=n.parentElement){
      const s=getComputedStyle(n);
      if(s.filter!=='none'||(n!==material&&Number(s.opacity)!==1))throw Error('带滤镜或祖先透明合成的衣料请先单独核实材质覆盖');
      if(n===svg)break;
    }
    const rest={};for(const [id,p] of Object.entries(model.rig.parameters))rest[id]=p.default??Math.max(p.min,Math.min(0,p.max));
    Object.assign(rest,rule.rest??{});const neutral=drawing.draw(rest,{inspectGeometry:true});
    const sourcePaint=materialStyle(material,contour),paintBox=rule.paintFrame==='keep-visible'?material.getBBox():null;
    let stablePaintBox=true;
    const sourceParent=nodePath(model,rule.material).slice(0,-1).reduce((v,key)=>v[key],model),parentId=sourceParent[1].id;
    if(!parentId)throw Error('材质的源父组需要稳定 ID');
    const parent=get(parentId),patchId=rule.id+'-completion',frame=patchFrame(back,material,parent);
    const sourceObjects=contour?indexTree(model.source.svg):null;
    if(outline)frame.outlineToMaterial=relativeSpace(material,outline);
    function inputs(observation,localOrder=false) {
      if(bridge){
        const paint=materialStyle(material,contour);
        if(Object.keys(sourcePaint).some(k=>paint[k]!==sourcePaint[k]))throw Error('衣料的填色、描边或透明度随姿态独立变化，请先统一其材质控制后再延续');
        if(paintBox&&stablePaintBox){const box=material.getBBox();stablePaintBox=['x','y','width','height'].every(k=>Math.abs(box[k]-paintBox[k])<=1e-6);}
      }
      const {instance,surface}=viewOfBack(back,observation,grid),holder=material.closest('[data-model-surface]');
      if(holder && holder!==instance)throw Error('材质有独立网格，请选择同一运动后件内的材质');
      if(outline&&outline.closest('[data-model-surface]')!==holder)throw Error('描边与填色位于不同的非线性变形表面');
      const f=visibleInstance(front),later=foregroundNeighbors(svg,instance);
      if(!localOrder&&!later.some(s=>s===f||s.contains(f)))throw Error('采样姿态中的绘序与已确认的前后关系不符');
      const current=patchFrame(back,material,parent);
      if(gap(frame.backToMaterial,current.backToMaterial)>1e-4||gap(frame.materialToParent,current.materialToParent)>1e-4)throw Error('材质相对后件有独立变形，请单独分组后检查');
      if(outline&&gap(frame.outlineToMaterial,relativeSpace(material,outline))>1e-4)throw Error('描边与填色在采样动作中分别运动，请核对其表面绑定');
      return {f,instance,surface,later:later.filter(s=>s!==f),compositing:contour?groupCoverage(svg,material,f,sourceObjects):null};
    }
    const relevant=contour?contactOrderRules(model,sourceObjects,rule):new Set();
    const activeOrder=state=>state.crossings.filter(id=>relevant.has(id));
    const neutralOrder=activeOrder(neutral).length>0;
    const initial=neutralOrder?inputs(drawing.draw(rest,{inspectGeometry:true,occlusion:false}),true):inputs(neutral);
    const [restFront,restMaterial]=await Promise.all([sampleAlpha(svg,back,grid,[initial.f],[],false,initial.surface,[],initial.compositing),
      sampleAlpha(svg,back,grid,[initial.instance],bridge?omitOutline:siblings,false,initial.surface,footprint,initial.compositing)]);
    const union=new Uint8Array(grid.w*grid.h),otherVisibility=contour?new Uint8Array(union.length):null,samples=[];
    const possible=contour?new Uint8Array(union.length):null;
    async function masksAt(time){
      const pose=sampleAuthoredMotion(model,time),context={animation:true,time,inspectGeometry:true},state=drawing.draw(pose,context);
      const active=activeOrder(state),order=neutralOrder||active.length?active:null;
      const {f,later,instance,surface,compositing}=order?inputs(drawing.draw(pose,{...context,occlusion:false}),true):inputs(state);
      const alpha=(nodes,exclude=[],clearClip=false,paintIds=[])=>sampleAlpha(svg,back,grid,nodes,exclude,clearClip,surface,paintIds,compositing);
      const arrays=await Promise.all([order?null:alpha([f]),alpha([instance],omitOutline,false,footprint),order?null:alpha(later,[f]),hasLocalClip(svg,back)?alpha([instance],omitOutline,true,footprint):null]);
      if(order)drawing.draw(pose,context);
      return {arrays,surface,compositing,order};
    }
    const classify=(masks,direct,visible,candidates)=>masks.order
      ?orderCandidates(grid,restFront,masks.arrays[1],masks.arrays[3],candidates,visible)
      :classifyExposure(grid,restFront,...masks.arrays,direct,visible,candidates);
    for(const time of [...new Set(rule.times)].sort((a,b)=>a-b)){
      const masks=await masksAt(time),{surface,compositing,order}=masks;
      samples.push({time,...classify(masks,union,otherVisibility,possible),...(surface?{materialTriangles:surface.regions.length}:{}),
        ...(compositing?{groupOpacity:compositing.groups}: {}),...(order?{localOrderRules:order}:{})});
    }
    const needed=union.reduce((a,b)=>a+b,0);
    const report={schema:1,sourceRevision:model.revision,sourceHash:model.source.sha256??null,inputSha256:exposureFingerprint(model),rule,referencePose:rest,
      samples,grid:{width:grid.w,height:grid.h,unitsPerPixel:grid.step},missingUnion:needed,unsupported:0,proposal:null};
    if(initial.compositing)report.compositing=initial.compositing;
    const possibleCells=possible?.reduce((n,v,i)=>n+(v&&!union[i]?1:0),0)??0;
    if(!needed&&!possibleCells){
      if(contour&&restFront.some((v,i)=>grid.inside[i]&&v>4)&&!restFront.some((v,i)=>grid.inside[i]&&v>=254))report.withheld='指定前件在默认姿态只部分覆盖此区域，没有完全遮住后件的证据';
      else if(samples.some(s=>s.maskedGeometry))report.withheld='已有后件几何受裁剪或蒙版限制，请检查对应的裁剪对象';
      else if(samples.some(s=>s.otherForeground))report.withheld='指定前件移开后，其他不透明图形仍盖着相应位置';
      return report;
    }
    drawing.draw(rest);
    const reused=contour&&reusedExposureMaterial(model.source.svg,rule);
    const continuation=(cells,refine)=>reused?{withheld:'同一材质在其他 use 中重复显示，请先拆成独立表面'}:
      nativeContour(material,svg,rule,grid,frame,restFront,cells,refine,otherVisibility);
    let searchMask=union;
    if(contour){
      const refine=rule.contourMode!=='unsplit';
      if(needed)Object.assign(report,continuation(union,refine));
      if(!report.proposal&&possibleCells){
        searchMask=union.map((v,i)=>v|possible[i]);
        delete report.rejectedContours;
        Object.assign(report,continuation(searchMask,refine));
        report.transmission={directCells:needed,possibleCells};
        if(report.proposal)delete report.withheld;
      }
      if(report.proposal?.paintBox&&!stablePaintBox){report.proposal=null;report.withheld='源材质框在动作中独立改变，应绑定到同一局部表面';}
    }else{
      const solid=sourcePaint.opacity==='1'&&sourcePaint.fillOpacity==='1'&&/^rgb\([\d.]+,\s*[\d.]+,\s*[\d.]+\)$/.test(sourcePaint.fill);
      const {mask,unsupported}=bridge?bridgeMaterial(grid,union,restMaterial,restFront,solid):supportedPixels(grid,union,restMaterial,restFront);
      report.unsupported=unsupported;const traced=traceExposure(grid,mask,frame.backToMaterial);
      if(traced.d){
        let paint;
        try{paint=exposurePaint(svg,material,patchId,bridge);}catch(e){report.withheld=e.message;return report;}
        report.proposal={id:patchId,...traced,transform:frame.materialToParent,paint,inferred:true};
      }
    }
    if(report.proposal){
      const baseline=await sampleComposite(svg,back,grid,initial.surface),whole=contour?await wholeNeutral(model,rest):null;
      Object.assign(report,await verifyRest(baseline,model,report,grid,whole));
      const altered=()=>report.restCheck.changedPixels||report.fullRestCheck?.changedPixels;
      if(altered()&&report.proposal.evidence?.representation==='pitch-bounded'){
        report.rejectedRepresentation={name:'pitch-bounded',local:report.restCheck,whole:report.fullRestCheck};
        const retry=continuation(searchMask,false);
        if(retry.proposal){report.proposal=retry.proposal;Object.assign(report,await verifyRest(baseline,model,report,grid,whole));}
      }
      if(altered()){report.proposal=null;report.withheld='候选改变了静止画面，请细化接触轮廓';}
    }
    if(report.proposal&&report.transmission){
      const readSource=async(time,eligible)=>{
        const masks=await masksAt(time);classify(masks,null,null,eligible);
        return sampleComposite(svg,back,grid,masks.surface);
      };
      const sourceWithoutFront=samples.some(s=>s.orderCandidates)?()=>{
        const {surface}=viewOfBack(back,drawing.draw(rest,{inspectGeometry:true}),grid);
        return sampleWithoutFront(svg,back,visibleInstance(front),grid,surface);
      }:null;
      const {witnessed,evidence}=await transmittedMaterial(exposureDraft(model,report),grid,report,union,readSource,sourceWithoutFront);
      Object.assign(report.transmission,evidence);report.missingUnion=needed+evidence.additionalCells;
      drawing.draw(rest);
      const verified=continuation(witnessed,report.proposal.evidence.representation!=='gap-only');
      if(verified.proposal?.d===report.proposal.d){report.proposal=verified.proposal;}
      else{
        report.proposal=null;
        if(verified.rejectedContours)report.rejectedContours=verified.rejectedContours;
        report.withheld=sourceWithoutFront?(evidence.unattributedCells?'默认姿态单独移走指定前件仍不足以核实此处的底布，请确认共同遮挡':'局部绘序切换后的成品未显露足够的候选轮廓'):'其他衣料透出的真实材质色差未覆盖足够的候选轮廓';
      }
    }
    if(contour)report.unsupported=report.missingUnion-(report.proposal?.evidence.witnessed??0);
    return report;
  }finally{iframe.remove();}
}
