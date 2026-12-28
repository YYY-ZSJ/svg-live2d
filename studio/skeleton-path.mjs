import {at,unit} from './geometry.mjs';
import {checkWeightedPoints,posePoints} from './weighted-points.mjs';
import {pathSegments} from './path-data.mjs';
import {contourEdges} from './eye-fit.mjs';
import {checkCubic,cubicGuide,cubicPoints} from './guide-cubic.mjs';
import {degrees} from './skeleton-transform.mjs';


function endpointTangent(segment,m,end,fallback){
  if(!segment||segment.arc)return fallback;
  const points=[segment.from,segment.c1,segment.c2,segment.q,segment.end].filter(Boolean);
  if(end)points.reverse();const a=points[0],b=points.find(p=>p[0]!==a[0]||p[1]!==a[1]);
  if(!b)return fallback;
  const sign=end?-1:1,dx=(b[0]-a[0])*sign,dy=(b[1]-a[1])*sign,x=m[0]*dx+m[2]*dy,y=m[1]*dx+m[3]*dy,l=Math.hypot(x,y);
  return l?{x:x/l,y:y/l}:fallback;
}

export function updatedGuide(record,d,matrix,tolerance){
  if(!record.guide||d!==record.d||matrix.some((v,i)=>Math.abs(v-record.matrix[i])>1e-10)){
    record.guide=pathGuide(d,matrix,tolerance);record.matrix=matrix;record.d=d;
  }
  return record.guide;
}

export function pathGuide(d,matrix=unit,tolerance=.01) {
  const segments=pathSegments(d);
  if(segments.filter(s=>s.type==='M').length!==1||segments.slice(0,-1).some(s=>s.type==='Z'))throw Error('路径约束需要一个连续子路径，请拆分多个 M 或 Z 后的片段');
  // A bound on the spectral norm keeps the flattening error in root SVG units under a nested transform.
  const scale=Math.sqrt(Math.max(matrix[0]**2+matrix[1]**2,matrix[2]**2+matrix[3]**2)+Math.abs(matrix[0]*matrix[2]+matrix[1]*matrix[3]));
  if(!Number.isFinite(scale)||scale<=0||!Number.isFinite(tolerance)||tolerance<=0)throw Error('路径约束的坐标系或误差无效');
  const edges=[];let length=0;
  for(const pair of contourEdges(d,tolerance/scale)){
    const [a,b]=pair.map(p=>at(matrix,p)),dx=b[0]-a[0],dy=b[1]-a[1],size=Math.hypot(dx,dy);
    if(size<=Number.EPSILON)continue;
    edges.push({a,x:dx/size,y:dy/size,start:length});length+=size;
  }
  if(!edges.length||!Number.isFinite(length))throw Error('路径约束引用的轮廓没有有效弧长');
  const closed=segments.at(-1).type==='Z';
  const drawn=segments.filter(s=>s.type!=='M'),start=edges[0],last=edges.at(-1);
  const end=at(matrix,drawn.at(-1).end),head=endpointTangent(drawn[0],matrix,false,start),tail=endpointTangent(drawn.at(-1),matrix,true,last);
  function sample(distance){
    const s=closed?((distance%length)+length)%length:distance;
    if(!closed&&(s<=0||s>=length)){
      const e=s<=0?head:tail,p=s<=0?start.a:end,offset=s<=0?s:s-length;
      return {point:[p[0]+e.x*offset,p[1]+e.y*offset],angle:degrees(Math.atan2(e.y,e.x)),distance,s};
    }
    let lo=0,hi=edges.length;
    while(hi-lo>1){const mid=(lo+hi)>>1;if(edges[mid].start<=s)lo=mid;else hi=mid;}
    const e=edges[lo],offset=s-e.start;
    return {point:[e.a[0]+offset*e.x,e.a[1]+offset*e.y],angle:degrees(Math.atan2(e.y,e.x)),distance,s};
  }
  return {length,closed,sample};
}

// Keep the user's order for unrelated rules. A weighted guide must see the final transforms of its drivers.
export function guideOrder(rules,byId){
  if(!rules.some(r=>r.guide?.weights))return rules;
  const writers=new Map(),done=new Set(),pending=new Set(),ordered=[];
  for(const rule of rules)for(const id of rule.bones??[rule.bone]){
    if(!writers.has(id))writers.set(id,[]);
    writers.get(id).push(rule);
  }
  function visit(rule){
    if(done.has(rule))return;
    if(pending.has(rule))throw Error('路径导向依赖循环 '+[...pending,rule].map(r=>r.id).join(' → '));
    pending.add(rule);
    const ids=new Set((rule.guide?.weights??[]).flatMap(row=>Object.keys(row).filter(id=>row[id]>0)));
    for(const id of ids)for(let b=byId.get(id);b;b=byId.get(b.parent))
      for(const prior of writers.get(b.id)??[])visit(prior);
    pending.delete(rule);done.add(rule);ordered.push(rule);
  }
  rules.forEach(visit);return ordered;
}

export function checkPathRule(c,bones,index,checkDrivers,rig){
  if(!c.guide&&index.get(c.path)?.[0]!=='path')throw Error('路径约束需要现有 SVG path 的稳定 ID');
  if(!Array.isArray(c.bones)||!c.bones.length||new Set(c.bones).size!==c.bones.length||c.bones.some(id=>!bones.has(id)))throw Error('路径约束需要有序且不重复的骨骼');
  if(!['fixed','percent'].includes(c.positionMode??'fixed')||!['fixed','percent','length','proportional'].includes(c.spacingMode??'fixed'))throw Error('未知的路径位置或间距模式');
  if(!['tangent','chain','chainScale','none'].includes(c.rotate??'tangent'))throw Error('路径跟随方向应为 tangent、chain、chainScale 或 none');
  if(![c.position??0,c.spacing??0,c.angleOffset??0].every(Number.isFinite)||![c.translateMix??1,c.rotateMix??1].every(v=>Number.isFinite(v)&&v>=0&&v<=1))throw Error('路径位置、间距、旋转偏移或混合无效');
  if(!['inherit','world','display'].includes(c.space??'inherit'))throw Error('路径排布空间无效');
  if(c.angleBone!==undefined&&!bones.has(c.angleBone))throw Error('路径角度参考骨无效');
  if(c.translateMixY!==undefined&&(!Number.isFinite(c.translateMixY)||c.translateMixY<0||c.translateMixY>1))
    throw Error('路径纵向混合无效');
  if([c.connect,c.scaleSpacing].some(v=>v!==undefined&&typeof v!=='boolean'))throw Error('路径连接和距离开关无效');
  if(c.tolerance!=null&&(!Number.isFinite(c.tolerance)||c.tolerance<=0))throw Error('弧长采样误差需大于零');
  if(c.drivers)checkDrivers(c.drivers,rig,['position','spacing','translateMix','translateMixY','rotateMix']);
  if(c.fitLast!==undefined&&typeof c.fitLast!=='boolean')throw Error('末段跟随开关无效');
  if(c.guide){
    const {vertices,weights,bindOffsets,curve,closed}=c.guide;
    checkWeightedPoints(vertices,weights,bones,bindOffsets);
    if(curve==='cubic')checkCubic(c.guide);
    else if((curve??'polyline')!=='polyline'||c.guide.endHandles||c.guide.sampling)throw Error('导向形状或采样方式无效');
    if(closed!==undefined&&typeof closed!=='boolean')throw Error('路径闭合开关无效');
    return;
  }
  const guide=index.get(c.path),contains=n=>n===guide||n.slice(2).some(v=>Array.isArray(v)&&contains(v));
  if((rig.deformers??[]).some(d=>d.targets.some(id=>index.has(id)&&contains(index.get(id)))))throw Error('导向处于参数变形器内，请使用在骨骼求解前可确定的导向路径 '+c.path);
  for(const record of [...(rig.forms??[]),...(rig.curves??[]),...(rig.physics??[]),...(rig.meshLinks??[])]){
    const n=index.get(record.target);if(n&&contains(n))throw Error('导向路径位于受蒙皮、关键形、曲线或动力驱动的目标内，请将独立可编辑导向移到同级');
  }
  const byId=new Map((rig.bones??[]).map(b=>[b.id,b]));
  for(const skin of rig.skins??[]){
    const node=index.get(skin.target);if(!node||!contains(node))continue;
    const all=Object.entries(skin.weights??{}).filter(([,w])=>w>0);
    if(skin.mesh||all.length!==1)throw Error('非线性后件或多骨混合上的导向需独立可编辑路径');
    for(let b=byId.get(all[0][0]);b;b=byId.get(b.parent))if(c.bones.includes(b.id))throw Error('导向不可受本约束控制的骨骼或其后代驱动');
  }
  pathGuide(index.get(c.path)[1].d,unit,c.tolerance);
}

export function guidePath(guide,points=guide.vertices){
  const command=guide.curve==='cubic'?'C':'L';
  if(guide.curve==='cubic')points=cubicPoints(guide,points);
  return 'M'+points[0]+command+points.slice(1).join(' ')+(guide.closed?'Z':'');
}

export function weightedGuide({guide,offsets,tolerance},delta){
  const points=posePoints(guide.vertices,offsets,guide.weights,delta,guide.bindOffsets);
  if(guide.curve==='cubic')return cubicGuide(guide,points,tolerance);
  return {...pathGuide(guidePath(guide,points),unit,tolerance),points};
}
