import {at} from './geometry.mjs';
import {pathSegments,serializeSegments} from './path-data.mjs';
import {openExportFrame} from './export-frame.mjs';
import {foregroundNeighbors,relativeSpace,sampleAlpha} from './exposure-render.mjs';
import {sourceFingerprint} from './source-identity.mjs';
import {digestText} from './resource-digest.mjs';
import {nativeStrokeSampling} from './source-stroke-record.mjs';
import {endpointClearancePx,measureSourceEnds} from './source-stroke-ends.mjs';
import {discoverStrokeFronts} from './source-stroke-fronts.mjs';
import {sourceFillOutlines,sourceEffect} from './source-fill-outlines.mjs';
import {measureContourPaint} from './source-contour-paint.mjs';
import {reviewSurface} from './source-surface-review.mjs';
import {locateSourceContours} from './source-contour-pick.mjs';

const {visibleRunPx,sampleSpacingPx,minimumInk,coveredAlpha,opaqueAlpha}=nativeStrokeSampling;
const maxSamples=48000,maxSide=2048,maxTargets=64;
function sampling(view,pixelSize){
  if(!Array.isArray(view)||view.length!==4||!view.every(Number.isFinite)||view[2]<=0||view[3]<=0)throw Error('请输入有效的原稿取景框');
  const max=pixelSize??Math.min(768,Math.max(16,Math.ceil(Math.max(view[2],view[3]))));
  if(!Number.isInteger(max)||max<16||max>maxSide)throw Error('测量长边必须在 16 到 2048 像素内');
  const step=Math.max(view[2],view[3])/max;
  return {x:view[0],y:view[1],w:Math.ceil(view[2]/step),h:Math.ceil(view[3]/step),step};
}

function subpaths(d){
  const groups=[];
  for(const s of pathSegments(d)){
    if(s.type==='M')groups.push([]);
    groups.at(-1).push({...s,command:s.type});
  }
  return groups;
}

function lineLengths(segs){
  if(segs[0]?.type!=='M')return null;
  const distances=new Float64Array(segs.length);
  for(let i=1;i<segs.length;i++){
    if(!['L','H','V','Z'].includes(segs[i].type))return null;
    const [x,y]=segs[i-1].end,[u,v]=segs[i].end;
    distances[i]=distances[i-1]+Math.hypot(u-x,v-y);
  }
  return distances;
}

// Both the arc distances and sample positions increase monotonically. Walk
// long polylines once instead of asking the browser to traverse from M at every step.
function lineSamples(segs,distances,matrix,steps){
  const length=distances.at(-1);
  const points=[at(matrix,segs[0].end)];
  let j=1;
  for(let i=1;i<steps;i++){
    const position=length*i/steps;
    while(j<distances.length-1&&distances[j]<position)j++;
    const t=(position-distances[j-1])/(distances[j]-distances[j-1]);
    const [x,y]=segs[j-1].end,[u,v]=segs[j].end;
    points.push(at(matrix,[x+(u-x)*t,y+(v-y)*t]));
  }
  points.push(at(matrix,segs.at(-1).end));
  return points;
}

export function flatten(svg,node,segs,grid){
  const distances=lineLengths(segs),matrix=relativeSpace(svg,node);
  let native;
  if(!distances){
    native=svg.ownerDocument.createElementNS(svg.namespaceURI,'path');
    native.setAttribute('d',serializeSegments(segs));
  }
  const length=distances?distances.at(-1):native.getTotalLength();
  // Upper singular value prevents skipping samples on the enlarged axis of a skewed path.
  const [a,b,c,d]=matrix,f=a*a+b*b+c*c+d*d,det=a*d-b*c;
  const scale=Math.sqrt((f+Math.sqrt(Math.max(0,f*f-4*det*det)))/2);
  const steps=Math.max(1,Math.ceil(length*scale/(sampleSpacingPx*grid.step)));
  if(!Number.isFinite(steps)||steps>maxSamples||scale<=0)throw Error('笔触过长或变换无效，请拆分源路径后检查');
  if(distances)return {length,points:lineSamples(segs,distances,matrix,steps)};
  return {length,points:Array.from({length:steps+1},(_,i)=>{
    const p=native.getPointAtLength(length*i/steps);return at(matrix,[p.x,p.y]);
  })};
}

function state(point,grid,planes){
  const x=Math.floor((point[0]-grid.x)/grid.step),y=Math.floor((point[1]-grid.y)/grid.step);
  if(x<0||x>=grid.w||y<0||y>=grid.h)return 'outside';
  const i=y*grid.w+x;
  if(planes.ink[i]<minimumInk)return 'unpainted';
  if(planes.other[i]>=coveredAlpha)return 'other-front';
  return planes.front[i]>=coveredAlpha?'covered':'visible';
}

function spans(trace,grid,planes){
  const {points,length}=trace,rows=[];let prev;
  const cumulative=[0];
  for(let i=0;i<points.length;i++){
    if(i)cumulative.push(cumulative.at(-1)+Math.hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1])/grid.step);
    const key=state(points[i],grid,planes);
    if(key!==prev){rows.push({key,start:i,end:i});prev=key;}else rows.at(-1).end=i;
  }
  const result=[],counts={};
  rows.forEach(({key,start,end},i)=>{
    counts[key]=(counts[key]??0)+end-start+1;
    const left=rows[i-1],right=rows[i+1];
    if(key!=='covered'||left?.key!=='visible'||right?.key!=='visible')return;
    if([left,right].some(r=>cumulative[r.end]-cumulative[r.start]<visibleRunPx))return;
    let opaque=0;
    for(const [x,y] of points.slice(start,end+1)){
      const index=Math.floor((y-grid.y)/grid.step)*grid.w+Math.floor((x-grid.x)/grid.step);
      if(planes.front[index]>=opaqueAlpha)opaque++;
    }
    const lo=start-1,hi=end+1,unit=length/(points.length-1);
    if(!opaque){counts['partial-only']=(counts['partial-only']??0)+1;return;}
    result.push({range:[lo*unit,hi*unit],boundaryIntervals:[[lo*unit,start*unit],[end*unit,hi*unit]],
      opaqueSamples:opaque,coveredSamples:end-start+1,points:points.slice(lo,hi+1)});
  });
  return {spans:result,states:counts};
}

function unsupported(node,svg){
  const c=getComputedStyle(node);
  if(node.localName!=='path'||!node.getAttribute('d')||c.stroke==='none'||c.fill!=='none')return '请选择带描边、无填色的源 path';
  for(let n=node;n&&n!==svg.parentElement;n=n.parentElement){const css=getComputedStyle(n);
    if(css.filter!=='none'||css.mixBlendMode!=='normal'||['markerStart','markerMid','markerEnd'].some(k=>css[k]&&css[k]!=='none'))return '滤镜、混合或附加标记的独立贡献尚未验证';}
  return cssOwnsGeometry(node)?'CSS 接管源几何，请先分离实际 d':null;
}
function cssOwnsGeometry(node){
  const old=node.getAttribute('d'),paint=getComputedStyle(node).d;
  try{node.setAttribute('d',old==='M0 0'?'M1 0':'M0 0');return Boolean(paint&&getComputedStyle(node).d===paint);}
  finally{node.setAttribute('d',old);}
}

function reused(el,svg){
  const ids=new Set();for(let p=el;p&&p!==svg;p=p.parentElement)if(p.id)ids.add('#'+p.id);
  return [...svg.querySelectorAll('use')].some(n=>ids.has(n.getAttribute('href')??n.getAttributeNS('http://www.w3.org/1999/xlink','href')));
}

function boxInSvg(svg,n){
  const b=n.getBBox(),m=relativeSpace(svg,n);
  const corner=[[b.x,b.y],[b.x+b.width,b.y],[b.x+b.width,b.y+b.height],[b.x,b.y+b.height]].map(p=>at(m,p));
  return [Math.min(...corner.map(p=>p[0])),Math.min(...corner.map(p=>p[1])),Math.max(...corner.map(p=>p[0])),Math.max(...corner.map(p=>p[1]))];
}
const intersects=(a,b,pad)=>a[0]<=b[2]+pad&&a[2]+pad>=b[0]&&a[1]<=b[3]+pad&&a[3]+pad>=b[1];
function candidates(svg,foreground,grid,padding=1){
  const roi=[grid.x,grid.y,grid.x+grid.w*grid.step,grid.y+grid.h*grid.step];
  // Rendered front alpha, including its stroke or clipping, bounds the query in the caller.
  const ids=[];
  for(const node of svg.querySelectorAll('path[id]')){
    if(node.closest('defs,mask,clipPath,symbol,pattern,marker')||foreground.contains(node)||
      !(node.compareDocumentPosition(foreground)&Node.DOCUMENT_POSITION_FOLLOWING))continue;
    const css=getComputedStyle(node);if(css.fill!=='none'||css.stroke==='none')continue;
    if(intersects(roi,boxInSvg(svg,node),grid.step*padding))ids.push(node.id);
    if(ids.length>maxTargets)throw Error('该范围内待查笔触超过 64 条，请缩小取景或指定一批源路径');
  }
  return ids;
}

function exclusion(svg,node,foreground){
  if(node.closest('defs,clipPath,mask,marker,symbol,pattern')||reused(node,svg))return '请选取独立显示的源笔触，定义区或多个 use 实例需按实例检查';
  if(node.contains(foreground)||foreground.contains(node)||!(node.compareDocumentPosition(foreground)&Node.DOCUMENT_POSITION_FOLLOWING))
    return '指定对象没有在此源笔触前方独立绘制';
  return unsupported(node,svg);
}

async function inspectPath(svg,node,foreground,grid,front){
  const base={target:node.id,subpaths:[]},reason=exclusion(svg,node,foreground);
  if(reason)return {...base,withheld:reason};
  const d=node.getAttribute('d'),groups=subpaths(d);base.pathHash=digestText(d);base.localToRoot=relativeSpace(svg,node);
  const other=await sampleAlpha(svg,svg,grid,foregroundNeighbors(svg,node),[foreground]);
  const all=await sampleAlpha(svg,svg,grid,[node]);
  for(const [index,g] of groups.entries()){
    if(g.some(s=>s.type==='Z')){base.subpaths.push({index,withheld:'闭合轮廓的跨首尾笔触尚未验证'});continue;}
    const trace=flatten(svg,node,g,grid);if(trace.length<=0){base.subpaths.push({index,withheld:'子路径长度为零'});continue;}
    let ink=all;
    if(groups.length>1){
      // Material gradients may use the original compound bounding box. Intersect the
      // isolated and full paint; overlapping subpaths cannot supply an absent segment.
      try{node.setAttribute('d',serializeSegments(g));ink=await sampleAlpha(svg,svg,grid,[node]);}
      finally{node.setAttribute('d',d);}
      ink=ink.map((v,i)=>Math.min(v,all[i]));
    }
    base.subpaths.push({index,length:trace.length,...spans(trace,grid,{ink,front,other})});
  }
  return base;
}

export async function inspectSourceStrokes(model,query){
  let requested=query?.targets??(query?.target?[query.target]:null),frontId=query?.foreground;
  const view=query?.view??model.view,fingerprint=sourceFingerprint(model),orderId=query?.localOrder;
  const whole=query?.discoverForegrounds===true,contour=query?.contour;
  const newId=query?.splitId,revision=model.revision,owner=query?.surfaceOwner;
  if(owner!==undefined&&(!contour||typeof owner!=='string'||!owner||owner===contour||query.view!==undefined||
     newId!==undefined||query.point!==undefined||query.subpath!==undefined))
    throw Error('整片随动只需原稿路径、独立的主体路径和整图测量尺寸');
  if(newId!==undefined&&(contour===undefined||typeof newId!=='string'||!newId.trim()||query.view!==undefined))
    throw Error('检查分离后的静止外观需要整个原画和新的绘片 ID');
  if(contour!==undefined&&(typeof contour!=='string'||!contour||whole||requested||frontId||orderId||query.endpoints||query.authoredOutlines))
    throw Error('子路径贡献检查需要单独指定源路径和序号');
  if(whole&&(frontId||requested||orderId||query.view))throw Error('整图检索只接受原稿和测量分辨率');
  if(orderId){
    const cache=model.structure?.nativeOrders,region=cache?.candidates.find(c=>c.id===orderId);
    if(!region||region.status==='rejected'||cache.sourceFingerprint!==fingerprint)throw Error('请使用当前源稿已测量且未拒绝的局部前后关系');
    if(frontId||requested)throw Error('使用原生局部关系时请单独传 localOrder');
    requested=[region.behind];frontId=region.front;
  }
  if(contour===undefined&&!whole&&!frontId||requested!==null&&(!Array.isArray(requested)||!requested.length||requested.length>maxTargets||
    requested.some(s=>typeof s!=='string'||!s)||new Set(requested).size!==requested.length))throw Error('请指定前件，可另选至多 64 条不同的源笔触');
  const grid=sampling(view,query.pixelSize),raw={...model,rig:{surfaces:[],strands:[],eyes:[],occlusion:[],parameters:{}},animation:{duration:1,tracks:{}},pose:{}};
  const frame=await openExportFrame(raw,{view:model.view,width:grid.w,height:grid.h});
  try{
    const {svg}=frame;
    if(contour!==undefined){
      const pathFor=id=>{
        const node=svg.getElementById(id);
        if(node?.localName!=='path'||!node.getAttribute('d')||node.closest('defs,clipPath,mask,marker,symbol,pattern')||reused(node,svg))
          throw Error('请选择有独立显示实例的原稿路径');
        if(cssOwnsGeometry(node))throw Error('CSS 接管了源几何，请先分离实际 d');
        return node;
      };
      const node=pathFor(contour);
      if(owner!==undefined)return await reviewSurface(model,svg,node,pathFor(owner),grid,fingerprint);
      if(query.point!==undefined){
        if(query.subpath!==undefined||newId!==undefined)throw Error('定位子轮廓时只需原稿路径和点击坐标');
        const result=locateSourceContours(svg,node,query.point,grid);
        return {...result,id:'contour-point/'+digestText(JSON.stringify([fingerprint,contour,query.point,view,grid.step])),
          basis:'rest-svg-contour-geometry',sourceRevision:model.revision,sourceFingerprint:fingerprint,grid};
      }
      const result=await measureContourPaint(svg,node,query.subpath,grid,
        newId===undefined?null:{model,raw,newId,fingerprint,revision});
      if(model.revision!==revision)throw Error('测量期间工程已变更，请重新检查子路径');
      return {...result,id:'contour/'+digestText(JSON.stringify([fingerprint,contour,query.subpath,view,grid.w,grid.h,newId??null])),
        basis:'rest-svg-contour-removal',sourceRevision:model.revision,sourceFingerprint:fingerprint,grid};
    }
    const authoredOutlines=query.authoredOutlines===true;
    const blocked=!authoredOutlines&&Array.from(svg.querySelectorAll('*')).some(n=>{
      if(n.closest('defs,mask,clipPath,pattern,marker,symbol'))return false;
      const s=getComputedStyle(n);return s.mixBlendMode!=='normal'||s.filter!=='none';
    });
    if(blocked)throw Error('此画面含会改变局部贡献的滤镜或混合模式，请先隔离相关源件');
    if(whole){
      const result=await discoverStrokeFronts(svg,grid,{boxInSvg,reused,authoredOutlines}),observations=[];
      for(const foreground of result.inspectedFronts){
        const item=await inspectSourceStrokes(model,{foreground,pixelSize:query.pixelSize,endpoints:true,authoredOutlines});
        observations.push({...item,selection:'whole-svg-source-ends-and-foreground-alpha'});
      }
      return {id:'whole-source-ends/'+fingerprint,sourceRevision:model.revision,sourceFingerprint:fingerprint,
        basis:'whole-svg-source-ends-and-foreground-alpha',grid,...result,observations};
    }
    const fore=svg.getElementById(frontId);if(!fore)throw Error('前件不存在 '+frontId);
    if(authoredOutlines&&sourceEffect(fore))throw Error('所选原画前件含有滤镜或混合，需单独核对');
    if(fore.closest('defs,clipPath,mask,marker,symbol,pattern')||reused(fore,svg))throw Error('请选取独立显示的前件');
    const front=await sampleAlpha(svg,svg,grid,[fore]),strokes=[];
    let ids=requested;
    if(!ids){
      let x=grid.w,y=grid.h,xx=-1,yy=-1;
      for(let i=0;i<front.length;i++)if(front[i]>=coveredAlpha){
        const col=i%grid.w,row=Math.floor(i/grid.w);x=Math.min(x,col);y=Math.min(y,row);xx=Math.max(xx,col);yy=Math.max(yy,row);
      }
      ids=xx<x?[]:candidates(svg,fore,{x:grid.x+x*grid.step,y:grid.y+y*grid.step,w:xx-x+1,h:yy-y+1,step:grid.step},query.endpoints?endpointClearancePx:1);
    }
    if(query.endpoints){
      const result=await measureSourceEnds(svg,fore,ids,grid,front,node=>{
        const reason=exclusion(svg,node,fore);if(reason)return {reason};
        const groups=subpaths(node.getAttribute('d'));
        if(groups.length!==1||groups[0].some(s=>s.type==='Z'))return {reason:'跨件配对须先取得一条独立的开放子路径'};
        return {...flatten(svg,node,groups[0],grid),localToRoot:relativeSpace(svg,node)};
      },authoredOutlines?(traces,full)=>sourceFillOutlines(svg,fore,traces,full,front,grid,{boxInSvg,subpaths,flatten,reused,cssOwnsGeometry}):null);
      const id='endpoints/'+digestText(JSON.stringify([frontId,ids,view,grid.w,grid.h]));
      return {...result,id,sourceRevision:model.revision,sourceFingerprint:fingerprint,basis:'native-endpoint-paint-removal',
        selection:orderId?'native-paint-removal-pair':requested?'specified-source-paths':'foreground-alpha-and-source-bounds'};
    }
    for(const id of ids){const node=svg.getElementById(id);if(!node)throw Error('源笔触不存在 '+id);
      strokes.push(await inspectPath(svg,node,fore,grid,front));}
    const selection=orderId?'native-paint-removal-pair':requested?'specified-source-paths':'foreground-alpha-and-source-bounds';
    const id='stroke/'+digestText(JSON.stringify([selection,orderId??null,frontId,ids,view,grid.w,grid.h]));
    return {schema:1,id,basis:'native-stroked-subpath-alpha',sourceRevision:model.revision,sourceFingerprint:fingerprint,localOrder:orderId??null,
      selection,foreground:frontId,view:[...view],pixelSize:[grid.w,grid.h],step:grid.step,sampleSpacingPx,minimumInk,coveredAlpha,opaqueAlpha,visibleRunPx,strokes};
  }finally{frame.close();}
}
