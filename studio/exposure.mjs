import {openExportFrame} from './export-frame.mjs';
import {sampleAuthoredMotion} from './motion-runtime.mjs';
import {classifyExposure,orderCandidates,supportedPixels,traceExposure} from './exposure-grid.mjs';
import {foregroundNeighbors,visibleInstance,viewOfBack,sampleAlpha,sampleComposite,sampleWithoutFront,hasLocalClip,relativeSpace} from './exposure-render.mjs';
import {exposurePaint,patchFrame,materialStyle} from './exposure-paint.mjs';
import {exposureInput,exposureFingerprint,reusedExposureMaterial,contactOrderRules} from './exposure-input.mjs';
import {indexTree} from './model.mjs';
import {nodePath} from './change-data.mjs';
import {bridgeMaterial} from './exposure-bridge.mjs';
import {nativeContour,spanWindowFor} from './exposure-contour-dom.mjs';
import {wholeNeutral,exposureDraft,verifyRest} from './exposure-verification.mjs';
import {groupCoverage} from './exposure-composition.mjs';
import {transmittedMaterial} from './exposure-transmission.mjs';
import {checkExposureRule,checkExposureMotion,exposureSamples} from './exposure-studies.mjs';
import {unit} from './geometry.mjs';
import {prepareArea,contactArea} from './exposure-area.mjs';

const gap=(a,b)=>Math.max(...a.map((v,i)=>Math.abs(v-b[i])));
function siblingsOfMaterial(back,material) {
  const exclude=[];
  for(let n=material;n!==back;n=n.parentElement)for(const other of n.parentElement.children){
    if(other!==n&&!['defs','style','metadata'].includes(other.localName))exclude.push(other);
  }
  return exclude;
}

export async function analyzeExposure(model,rule) {
  rule=prepareArea(rule,model.animation.duration);
  checkExposureRule(rule);checkExposureMotion(model,rule);
  const contour=rule.coverage==='material-contour',bridge=contour||rule.coverage==='material-bridge';
  const footprint=bridge?[rule.material,...(model.exposures??[]).filter(r=>(!r.contour||r.contour.localSpan)&&r.rule.material===rule.material&&r.rule.back===rule.back).map(r=>r.id+'-completion')]:[];
  model=structuredClone(exposureInput(model));
  // Both sides of the comparison need the exporter's viewport rounding and pixel ratio.
  const drawing=await openExportFrame(model,{});
  try {
    const {svg}=drawing,get=id=>{const el=svg.getElementById(id);if(!el)throw Error('接触对象不存在 '+id);return el;};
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
    const area=contactArea(model,drawing,back,rule),{rest,neutral,grid}=area;
    rule=area.rule;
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
    async function masksAt(sample){
      const pose=sample.pose??sampleAuthoredMotion(model,sample.time);
      const context=sample.pose?{inspectGeometry:true}:{animation:true,time:sample.time,inspectGeometry:true};
      const state=drawing.draw(pose,context);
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
    for(const sample of exposureSamples(rule,rest)){
      const masks=await masksAt(sample),{surface,compositing,order}=masks;
      samples.push({...sample,...classify(masks,union,otherVisibility,possible),...(surface?{materialTriangles:surface.regions.length}:{}),
        ...(compositing?{groupOpacity:compositing.groups}: {}),...(order?{localOrderRules:order}:{})});
    }
    const needed=union.reduce((a,b)=>a+b,0);
    const report={schema:1,sourceRevision:model.revision,sourceHash:model.source.sha256??null,inputSha256:exposureFingerprint(model),rule,referencePose:rest,
      samples,grid:{width:grid.w,height:grid.h,unitsPerPixel:grid.step},missingUnion:needed,unsupported:0,proposal:null};
    if(needed)report.missingRegion=traceExposure(grid,union,unit).d;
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
      const name=report.proposal.evidence?.representation;
      if(altered()&&(name==='pitch-bounded'||name==='source-span')){
        report.rejectedRepresentation={name,local:report.restCheck,whole:report.fullRestCheck};
        const spanWindow=name==='source-span'&&spanWindowFor(svg,material,grid,restFront,report.proposal);
        const retry=name==='pitch-bounded'?continuation(searchMask,false).proposal:spanWindow&&{...report.proposal,spanWindow};
        if(retry){
          report.proposal=retry;
          Object.assign(report,await verifyRest(baseline,model,report,grid,whole,sourcePaint));
        }
      }
      if(report.spanStyleMismatch){report.proposal=null;report.withheld='原路径与局部补绘受不同样式控制，请先统一材质和遮罩';}
      else if(altered()){report.proposal=null;report.withheld='候选改变了静止画面，请细化接触轮廓';}
    }
    if(report.proposal&&report.transmission){
      const readSource=async(sample,eligible)=>{
        const masks=await masksAt(sample);classify(masks,null,null,eligible);
        return sampleComposite(svg,back,grid,masks.surface);
      };
      const sourceWithoutFront=samples.some(s=>s.orderCandidates)?()=>{
        const {surface}=viewOfBack(back,drawing.draw(rest,{inspectGeometry:true}),grid);
        return sampleWithoutFront(svg,back,visibleInstance(front),grid,surface);
      }:null;
      const {witnessed,evidence}=await transmittedMaterial(exposureDraft(model,report),grid,report,union,readSource,sourceWithoutFront);
      Object.assign(report.transmission,evidence);report.missingUnion=needed+evidence.additionalCells;
      if(evidence.additionalCells)report.missingRegion=traceExposure(grid,witnessed,unit).d;
      drawing.draw(rest);
      const verified=continuation(witnessed,report.proposal.evidence.representation!=='gap-only');
      if(verified.proposal?.d===report.proposal.d){report.proposal.evidence=verified.proposal.evidence;}
      else{
        report.proposal=null;
        if(verified.rejectedContours)report.rejectedContours=verified.rejectedContours;
        report.withheld=sourceWithoutFront?(evidence.unattributedCells?'默认姿态单独移走指定前件仍不足以核实此处的底布，请确认共同遮挡':'局部绘序切换后的成品未显露足够的候选轮廓'):'其他衣料透出的真实材质色差未覆盖足够的候选轮廓';
      }
    }
    if(contour)report.unsupported=report.missingUnion-(report.proposal?.evidence.witnessed??0);
    return report;
  }finally{drawing.close();}
}
