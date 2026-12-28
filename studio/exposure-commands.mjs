import {nodePath,setValue,listSplice} from './change-data.mjs';
import {validNewId,assertCanRemove} from './vector-references.mjs';
import {pointsOf} from './path-data.mjs';
import {exposureFingerprint} from './exposure-input.mjs';
import {contourCandidates,contourModeFor} from './exposure-contour.mjs';
import {topologyRebinds} from './vector-topology-binding.mjs';
import {sharedOutline} from './exposure-outline.mjs';
import {pinContourPaint,releaseContourPaint} from './exposure-paint-change.mjs';
import {applySpanMask,releaseSpanMask} from './exposure-span-mask.mjs';
import {planExposureStudy,validateExposureStudies} from './exposure-studies.mjs';

const allowedGradient=new Set(['id','href','gradientUnits','gradientTransform','x1','y1','x2','y2','cx','cy','r','fx','fy','fr']);
function patchNodes(index,proposal) {
  const {id,d,transform,paint}=proposal;validNewId(index,id);
  if(typeof d!=='string'||!/^M[-+\d.]/.test(d)||/[^MLZ\d. eE+\-]/.test(d)||!pointsOf(d).length)throw Error('补片需是已检查的闭合路径');
  if(!Array.isArray(transform)||transform.length!==6||!transform.every(Number.isFinite))throw Error('材质空间无效');
  const nodes=[];
  if(paint.gradient){
    const [tag,attrs]=paint.gradient;
    if(!['linearGradient','radialGradient'].includes(tag)||!attrs||Object.keys(attrs).some(k=>!allowedGradient.has(k))||attrs.id!==id+'-paint'||!attrs.href?.startsWith('#')||!index.has(attrs.href.slice(1)))throw Error('补片渐变来源无效');
    validNewId(index,attrs.id);validNewId(index,id+'-defs');nodes.push(['defs',{id:id+'-defs'},[tag,{...attrs}]]);
  }
  const fill=paint.fill,match=/^url\(#([^()'"\s]+)\)$/.exec(fill);
  if(typeof fill!=='string'||(!match&&!/^(?:#[0-9a-f]+|[a-z]+|(?:rgba?|hsla?|color)\([\w\d., %/+()-]+\))$/i.test(fill)))throw Error('补片填色无效');
  if(match&&!index.has(match[1])&&!(paint.gradient&&match[1]===id+'-paint'))throw Error('补片引用的材质不存在');
  const attrs={id,d,fill,'fill-rule':'evenodd',stroke:'none',transform:'matrix('+transform.join(' ')+')',style:`fill:${fill}!important;stroke:none!important;fill-rule:evenodd!important`};
  for(const [key,property] of [['fillOpacity','fill-opacity'],['opacity','opacity']]){
    if(paint[key]===undefined)continue;
    if(!Number.isFinite(paint[key])||paint[key]<=0||paint[key]>1)throw Error('补片材质不透明度无效');
    attrs[property]=String(paint[key]);attrs.style+=';'+property+':'+attrs[property]+'!important';
  }
  nodes.push(['path',attrs]);
  return nodes;
}

export function validateExposure(model,index) {
  validateExposureStudies(model);
  const ids=new Set();
  for(const record of model.exposures??[]){
    const r=record.rule;
    if(!r||r.id!==record.id||ids.has(r.id)||record.inferred!==true||!record.confirmation?.trim())throw Error('推定补片的归属记录无效');
    ids.add(r.id);
    if(!index.has(r.front)||index.get(r.back)?.[0]!=='g'||!index.has(r.material)||!record.objects?.every(id=>index.has(id)))throw Error('补片仍引用已移除的对象，请先解除该补片 '+r.id);
    const a=nodePath(model,r.back);
    if(record.contour&&(!['enclosed-void','two-sided-polynomial','confirmed-line-corner'].includes(record.contour.evidence?.method)||
        typeof record.contour.beforeD!=='string'||typeof record.contour.d!=='string'||r.coverage!=='material-contour'))throw Error('源材质轮廓记录无效');
    if(record.contour?.evidence.method==='confirmed-line-corner'&&r.contourMode!=='corner')throw Error('此折角缺少局部结构确认');
    if(record.contour&&(record.contour.evidence.representation==='source-span')!==(r.contourMode==='source-span'))throw Error('此合并曲段与同一来源曲线的确认不符');
    const pin=record.contour?.fixedPaint;
    if(pin&&(r.paintFrame!=='keep-visible'||pin.node?.[1]?.id!==r.id+'-completion-paint'||!record.objects.includes(pin.node[1].id)||
       !['fill','style'].includes(pin.attribute)||typeof pin.after!=='string'||pin.before!==null&&typeof pin.before!=='string'))throw Error('原材质参考记录不完整');
    const outline=record.contour?.outline;
    if(r.outline&&(outline?.target!==r.outline||r.outline===r.material||index.get(r.outline)?.[0]!=='path'||
        typeof outline.beforeD!=='string'||typeof outline.d!=='string'))throw Error('共同描边归属已改变，请先移除旧补全');
    const local=record.contour?.localSpan;
    if(local&&(r.contourMode!=='source-span'||pin||outline||record.objects.length!==2||
       record.objects[0]!==r.id+'-completion-defs'||record.objects[1]!==r.id+'-completion'||
       !index.has(r.id+'-completion-outside')||!index.has(r.id+'-completion-inside')))
      throw Error('局部曲线补绘的遮罩或归属已改变');
    for(const id of record.contour&&!local?[r.material]:[r.material,r.id+'-completion']){
      const path=nodePath(model,id);
      if(!a.every((entry,i)=>entry===path[i]))throw Error('补片与材质必须属于同一个随动后件 '+r.id);
    }
  }
}

function changePath(model,index,id,expected,value){
  if(index.get(id)?.[1].d!==expected)throw Error('源轮廓又被编辑，请先撤销后续轮廓修改 '+id);
  if(topologyRebinds(model,index,id).length)throw Error('请先解除源路径的点索引绑定 '+id);
  return setValue(model,[...nodePath(model,id),1,'d'],value);
}
function removePatch(model,index,record) {
  const local=record.contour?.localSpan;
  if(record.contour&&!local){
    const {d,beforeD,outline}=record.contour,changes=[changePath(model,index,record.rule.material,d,beforeD)];
    if(outline)changes.push(changePath(model,index,outline.target,outline.d,outline.beforeD));
    if(record.contour.fixedPaint)changes.push(...releaseContourPaint(model,index,record.rule.material,record.contour.fixedPaint));
    return changes;
  }
  const detach=local?[releaseSpanMask(model,index,record)]:[];
  const removals=record.objects.map(id=>index.get(id));
  if(!local)for(let i=0;i<removals.length;i++){
    const n=removals[i];
    if(n?.[0]==='defs'&&n.slice(2).filter(Array.isArray).length>1)removals[i]=index.get(record.id+'-completion-paint');
  }
  const emptyScene=n=>{
    if(!Array.isArray(n))return n;
    if(local&&n===index.get(record.rule.material)){
      const {mask,...attrs}=n[1];return [n[0],attrs,...n.slice(2)];
    }
    return [n[0],n[1],...n.slice(2).filter(c=>!removals.includes(c)).map(emptyScene)];
  };
  const remaining={...model,source:{...model.source,svg:emptyScene(model.source.svg)}};
  for(const n of removals)assertCanRemove(remaining,n);
  const paths=removals.map(n=>nodePath(model,n[1].id));
  paths.sort((a,b)=>{for(let i=2;i<Math.min(a.length,b.length);i++)if(a[i]!==b[i])return b[i]-a[i];return b.length-a.length;});
  return [...detach,...paths.map(path=>listSplice(model,path.slice(0,-1),path.at(-1),1))];
}

export function planExposure(model,index,cmd) {
  if(cmd.op!=='exposure.apply'&&cmd.op!=='exposure.remove')return planExposureStudy(model,index,cmd);
  const records=model.exposures??[];
  if(cmd.op==='exposure.remove'){
    const n=records.findIndex(r=>r.id===cmd.id);if(n<0)throw Error('此补片不存在');
    return [...removePatch(model,index,records[n]),listSplice(model,['exposures'],n,1)];
  }
  const c=cmd.candidate,r=c?.rule;
  if(c?.schema!==1||!r||!c.proposal?.inferred||c.sourceRevision!==model.revision||c.sourceHash!==(model.source.sha256??null)||c.inputSha256!==exposureFingerprint(model))throw Error('补片候选过期或没有得到需补全的区域，请重新检查');
  if(typeof cmd.note!=='string'||!cmd.note.trim()||!r.evidence?.trim())throw Error('请记录接触依据和本次确认');
  if(records.some(p=>p.id===r.id)||c.proposal.id!==r.id+'-completion')throw Error('接触记录重复或 ID 不一致');
  const p=nodePath(model,r.material),back=nodePath(model,r.back);
  if(!index.has(r.front)||index.get(r.back)?.[0]!=='g'||index.get(r.material)?.[0]!=='path'||!back.every((v,i)=>v===p[i]))throw Error('接触部件及材质归属已改变');
  const record={id:r.id,rule:r,objects:[],inferred:true,confirmation:cmd.note,
    sourceRevision:c.sourceRevision,sourceHash:c.sourceHash,inputSha256:c.inputSha256,referencePose:c.referencePose,grid:c.grid,samples:c.samples,missingUnion:c.missingUnion,unsupported:c.unsupported};
  const changes=[];
  if(c.compositing)record.compositing=c.compositing;
  if(c.transmission)record.transmission=c.transmission;
  if(c.proposal.kind==='source-contour'){
    const {beforeD,d,evidence,target,backToMaterial}=c.proposal;
    if(r.coverage!=='material-contour'||target!==r.material||beforeD!==index.get(target)[1].d||
       !Array.isArray(backToMaterial)||backToMaterial.length!==6||!backToMaterial.every(Number.isFinite)||
       !Number.isFinite(c.grid?.unitsPerPixel)||c.grid.unitsPerPixel<=0)throw Error('源材质轮廓与候选不一致');
    const mode=contourModeFor(r,evidence?.representation!=='gap-only');
    if((evidence?.representation==='source-span')!==(mode==='source-span'))throw Error('请确认缺口两侧来自同一条三次曲线');
    const match=contourCandidates(beforeD,r.roi,backToMaterial,c.grid.unitsPerPixel,mode).find(row=>row.d===d&&row.method===evidence?.method);
    if(!match)throw Error('候选轮廓无法由当前源路径的两侧证据复算');
    const verified=mode==='source-span'?{...evidence,maxControlDeviationInBack:match.maxControlDeviationInBack,
      controlToleranceInBack:match.controlToleranceInBack}:evidence;
    record.contour={beforeD,d,evidence:verified,...(c.proposal.paintBinding?{paintBinding:c.proposal.paintBinding}:{})};
    if(c.proposal.spanWindow)changes.push(...applySpanMask(model,index,record,c.proposal));
    else changes.push(changePath(model,index,target,beforeD,d));
    if(c.proposal.paintBox){
      const pin=pinContourPaint(model,index,r,c.proposal);
      record.contour.fixedPaint=pin.record;record.objects.push(pin.record.node[1].id);changes.push(...pin.changes);
    }
    const o=c.proposal.outline;
    if(r.outline||o){
      if(o?.target!==r.outline||o.target===target||index.get(o.target)?.[0]!=='path'||!Array.isArray(o.toMaterial)||
         o.toMaterial.length!==6||!o.toMaterial.every(Number.isFinite)||typeof o.beforeD!=='string'||typeof o.d!=='string')throw Error('共同描边无效');
      const rebuilt=sharedOutline(o.beforeD,d,match,o.toMaterial);
      if(!rebuilt||rebuilt.d!==o.d)throw Error('描边位置或邻近曲线不吻合');
      changes.push(changePath(model,index,o.target,o.beforeD,o.d));record.contour.outline=o;
    }
  }else{
    const nodes=patchNodes(index,c.proposal);record.objects=nodes.map(n=>n[1].id);
    changes.push(listSplice(model,p.slice(0,-1),p.at(-1),0,nodes));
  }
  return [...changes,model.exposures?listSplice(model,['exposures'],records.length,0,[record]):setValue(model,['exposures'],[record])];
}
