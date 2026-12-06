import {segmentPolyline,distanceToChord} from './eye-fit.mjs';
import {sourceFingerprint} from './source-identity.mjs';
import {sourceSpaces} from './binding-anchors.mjs';
import {applyHairMaterials,hairMaterialField} from './hair-material-review.mjs';

const validPoint=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
// Rendered SVG CTMs round source transforms to float32, including large translations.
export const sameStrokeSpace=(a,b)=>a?.length===6&&b?.length===6&&a.every((v,i)=>
  Number.isFinite(v)&&Math.abs(v-b[i])<=4*2**-23*Math.max(1,Math.abs(v),Math.abs(b[i])));
// Trace indices are local to one inference. A re-analysis can assign the same index to a different stroke.
const endPosition=(c,i)=>c.cubic?.[i===0?0:3];
function sameObservation(a,i,b,j){
  const x=a.ends[i],y=b.ends[j],p=endPosition(a,i),q=endPosition(b,j);
  if(a.nativePairScope&&b.nativePairScope)return (i?a.owner:a.part)===(j?b.owner:b.part)&&x[1]===y[1];
  return String(x[0])===String(y[0])&&x[1]===y[1]&&validPoint(p)&&validPoint(q)&&distance(p,q)<1e-5;
}
export function validContinuation(c){
  return Array.isArray(c.ends)&&c.ends.length===2&&c.ends.every(p=>Array.isArray(p)&&p.length===2&&
    (Number.isSafeInteger(p[0])||typeof p[0]==='string')&&[0,1].includes(p[1]))&&
    String(c.ends[0][0])!==String(c.ends[1][0])&&Array.isArray(c.cubic)&&c.cubic.length===4&&c.cubic.every(validPoint)&&
    (!Object.hasOwn(c,'outlinePath')||Array.isArray(c.outlinePath)&&c.outlinePath.length>=2&&c.outlinePath.length<=2048&&
      c.outlinePath.every(validPoint)&&distance(c.outlinePath[0],c.cubic[0])<1e-6&&distance(c.outlinePath.at(-1),c.cubic[3])<1e-6);
}

export function exclusiveContinuation(a,b){
  return a.type==='strand-continuation'&&b.type===a.type&&a.ends?.some((_,i)=>b.ends?.some((_,j)=>sameObservation(a,i,b,j)));
}

export function visibleConnectionEnds(structure,connection){
  const traces=structure.hairTracks?.visible??[];
  return connection.ends?.map(([id])=>traces.find(f=>String(f.id)===String(id)));
}

// Reduce noisy contour samples once in the rest frame; preserve each visible endpoint.
export function simplifyTrace(points,epsilon){
  const keep=new Set([0,points.length-1]),spans=[[0,points.length-1]];
  while(spans.length){
    const [a,b]=spans.pop();let split=-1,maximum=epsilon;
    for(let i=a+1;i<b;i++){
      const deviation=distanceToChord(points[i],points[a],points[b]);
      if(deviation>maximum){split=i;maximum=deviation;}
    }
    if(split>=0){keep.add(split);spans.push([a,split],[split,b]);}
  }
  return [...keep].sort((a,b)=>a-b).map(i=>points[i]);
}

export function continuationSpine(structure,c,root,tolerance){
  const traces=c.review?.visibleContours??visibleConnectionEnds(structure,c)??[],ends=c.ends;
  if(!Array.isArray(ends)||ends.length!==2)throw Error('连接缺少两个可追踪的端点，请对原画重新分析');
  const directions=ends.map(([id,end],i)=>{
    const trace=traces.find(f=>String(f.id)===String(id));
    if(!trace||trace.points.length<2||!trace.points.every(validPoint)||![0,1].includes(end))throw Error('连接的可见线段已改变 '+id);
    const points=simplifyTrace(trace.points,tolerance);
    return (i===0?end===1:end===0)?points:points.reverse();
  });
  const [a,b]=directions,cubic=c.cubic;
  if(!Array.isArray(cubic)||cubic.length!==4||!cubic.every(validPoint)||
    distance(a.at(-1),cubic[0])>tolerance||distance(b[0],cubic[3])>tolerance)
    throw Error('隐藏候选曲线与当前可见端点未相接，请重新核对本处连接');
  const inner=(c.outlinePath??segmentPolyline({from:a.at(-1),c1:cubic[1],c2:cubic[2],end:b[0]},tolerance,true)).slice(1,-1);
  const all=[...a,...inner,...b].filter((p,i,points)=>!i||distance(p,points[i-1])>1e-8);
  if(all.length<3)throw Error('可见两段不足以建立中线');
  return root==='owner'?all.reverse():all;
}

export function detachContinuation(rig,id){
  const links=(rig.meshLinks??[]).filter(l=>l.evidence?.continuation===id);
  const curves=(rig.curves??[]).filter(c=>c.evidence?.continuation===id);
  return [...links.map(l=>({op:'meshLink.remove',id:l.id})),...curves.map(c=>({op:'curve.remove',id:c.id}))];
}

export function bindContinuation(model,cmd){
  const s=model.structure,c=s?.connections?.find(r=>r.id===cmd.id);
  if(!c||c.type!=='strand-continuation'||c.status!=='confirmed')throw Error('请先局部确认需要绑定的发束连接');
  if(c.review?.sourceFingerprint!==sourceFingerprint(model))throw Error('续线确认的原稿已改变，请重新分析和复核当前端点');
  if(cmd.materialsOnly===true)return applyHairMaterials(model,c);
  if(!['part','owner'].includes(cmd.root))throw Error('请选择第一段或第二段作为发根一侧');
  const parts=[c.part,c.owner].map(id=>s.parts.find(p=>p.id===id));
  if(parts.some(p=>!p||p.status==='rejected'||!['hair','strand'].includes(p.kind)))throw Error('请先将两个绘图片段复核为发束');
  if(c.nativePairScope){
    const spaces=sourceSpaces(model.source.svg),live=visibleConnectionEnds(s,c);
    for(const [i,p] of parts.entries()){
      const matrix=c.review?.visibleContours?.[i]?.localToRoot??live?.[i]?.localToRoot;
      if(!sameStrokeSpace(matrix,spaces.get(p.targets[0]).local))
        throw Error('无法重现该源笔触的材料坐标，请将变换写入独立 SVG 组并重新测量 '+p.id);
    }
  }
  if(cmd.root==='owner')parts.reverse();
  const targets=parts.flatMap(p=>p.targets);
  const materials=c.review?.materials,materialField=hairMaterialField(model,materials);
  const fills=materials?.selected?.map(r=>r.target)??[];
  if(new Set(targets).size!==targets.length)throw Error('连接两端引用了同一绘图，请先将需要独立运动的可见表面分片');
  const [,,w,h]=model.view,[px,py]=s.reference?.pixelSize??[w,h];
  const tolerance=cmd.tolerance??Math.max(w/px,h/py)/2;
  if(!Number.isFinite(tolerance)||tolerance<=0)throw Error('续线须使用正的静止 SVG 拟合误差');
  let spine=continuationSpine(s,c,cmd.root,tolerance);
  let axisEvidence;
  if(cmd.axis!=null){
    if(!Array.isArray(cmd.axis)||cmd.axis.length!==2||!cmd.axis.every(validPoint)||
       distance(...cmd.axis)<=tolerance||!cmd.axisNote?.trim())throw Error('人工驱动轴需要静止 SVG 中两个不同的点及复核依据');
    const [a,b]=cmd.axis;
    spine=[a,[(a[0]+b[0])/2,(a[1]+b[1])/2],b];
    axisEvidence={axis:structuredClone(cmd.axis),source:'operator',note:cmd.axisNote.trim()};
  }
  const id='continuation/'+c.id,param=cmd.parameter??'hairMotion',gain=cmd.gain??1;
  if(!Number.isFinite(gain))throw Error('续线驱动系数必须是有限数');
  const evidence={continuation:c.id,source:c.outlineWitnesses?.length?'reviewed-strokes-and-authored-fill-boundary':'reviewed-visible-contours-and-inferred-cubic',root:cmd.root,
    sourceFingerprint:c.review.sourceFingerprint,...(axisEvidence?{controlAxis:axisEvidence}:{})};
  const commands=detachContinuation(model.rig,c.id);
  if(!Object.hasOwn(model.rig.parameters,param))commands.push({op:'param.set',id:param,value:{min:-20,max:20,default:0,unit:'°'}});
  if((model.rig.curves??[]).some(r=>r.id===id&&r.evidence?.continuation!==c.id))throw Error('已有其他曲线使用此 ID '+id);
  commands.push({op:'curve.set',fit:true,fitTargets:targets,value:{id,target:targets[0],spine,space:'svg-rest',tolerance,
    ...(materialField?{materialField}:{}),
    controls:[{u:0,drivers:[]},{u:.5,drivers:[{parameter:param,gain:gain/2}]},{u:1,drivers:[{parameter:param,gain}]}],evidence}});
  for(const target of [...targets.slice(1),...fills]){
    const linkId=id+'/paint/'+target;
    if((model.rig.meshLinks??[]).some(l=>l.id===linkId&&l.evidence?.continuation!==c.id))throw Error('已有其他材质使用此 ID '+linkId);
    const fill=fills.includes(target);
    commands.push({op:'meshLink.set',value:{id:linkId,sourceKind:'curve',source:id,target,
      evidence:fill?{...evidence,materialRole:'paired-fill'}:evidence,...(fill?{render:'path'}:{})}});
  }
  return commands;
}
