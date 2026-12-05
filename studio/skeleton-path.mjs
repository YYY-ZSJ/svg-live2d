import {at,invert,unit} from './geometry.mjs';
import {pathSegments} from './path-data.mjs';
import {contourEdges} from './eye-fit.mjs';
import {aimWorld} from './skeleton-transform.mjs';

const clamp=v=>Math.max(0,Math.min(1,v));
const degrees=r=>r*180/Math.PI;

function endpointTangent(segment,m,end,fallback){
  if(!segment||segment.arc)return fallback;
  const points=[segment.from,segment.c1,segment.c2,segment.q,segment.end].filter(Boolean);
  if(end)points.reverse();const a=points[0],b=points.find(p=>p[0]!==a[0]||p[1]!==a[1]);
  if(!b)return fallback;
  const sign=end?-1:1,dx=(b[0]-a[0])*sign,dy=(b[1]-a[1])*sign,x=m[0]*dx+m[2]*dy,y=m[1]*dx+m[3]*dy,l=Math.hypot(x,y);
  return l?{x:x/l,y:y/l}:fallback;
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

export function checkPathRule(c,bones,index,checkDrivers,rig){
  if(index.get(c.path)?.[0]!=='path')throw Error('路径约束需要现有 SVG path 的稳定 ID');
  if(!Array.isArray(c.bones)||!c.bones.length||new Set(c.bones).size!==c.bones.length||c.bones.some(id=>!bones.has(id)))throw Error('路径约束需要有序且不重复的骨骼');
  if(!['fixed','percent'].includes(c.positionMode??'fixed')||!['fixed','percent','length','proportional'].includes(c.spacingMode??'fixed'))throw Error('未知的路径位置或间距模式');
  if(!['tangent','chain','none'].includes(c.rotate??'tangent'))throw Error('路径跟随方向应为 tangent、chain 或 none');
  if(![c.position??0,c.spacing??0,c.angleOffset??0].every(Number.isFinite)||![c.translateMix??1,c.rotateMix??1].every(v=>Number.isFinite(v)&&v>=0&&v<=1))throw Error('路径位置、间距、旋转偏移或混合无效');
  if(c.tolerance!=null&&(!Number.isFinite(c.tolerance)||c.tolerance<=0))throw Error('弧长采样误差需大于零');
  checkDrivers(c.drivers,rig,['position','spacing','translateMix','rotateMix']);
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

// Each bone blends in root space after its parent has been evaluated for this constraint.
// A child with zero translation mix therefore inherits its actual moved parent as usual.
export function pathTargets(c,guide,bones,driver) {
  const factor=guide.length/100,position=(c.position??0)+driver(c.drivers?.position),step=(c.spacing??0)+driver(c.drivers?.spacing);
  const lengths=c.bones.map(id=>bones.get(id).length),total=lengths.slice(0,-1).reduce((a,b)=>a+b,0);
  let distance=position*(c.positionMode==='percent'?factor:1);
  const poses=c.bones.map((id,i)=>{
    const result=guide.sample(distance);
    switch(c.spacingMode){
      case 'percent':distance+=step*factor;break;
      case 'proportional':distance+=total?step*factor*lengths[i]/total:0;break;
      case 'length':distance+=step+lengths[i];break;
      default:distance+=step;
    }
    return {id,...result};
  });
  const turnMix=clamp((c.rotateMix??1)+driver(c.drivers?.rotateMix))*(c.mix??1);
  const moveMix=clamp((c.translateMix??1)+driver(c.drivers?.translateMix))*(c.mix??1);
  const targets=new Map(poses.map((v,i)=>{
    if(c.rotate==='chain'&&poses[i+1]){
      const b=poses[i+1].point,dx=b[0]-v.point[0],dy=b[1]-v.point[1];
      if(Math.hypot(dx,dy)>1e-10)v.angle=degrees(Math.atan2(dy,dx));
    }
    v.angle+=c.angleOffset??0;return [v.id,v];
  }));
  function apply(b,local,parent,axes){
    const target=targets.get(b.id);if(!target)return;
    if(moveMix){
      const p=at(invert(parent),target.point);
      local.x+=(p[0]-local.x)*moveMix;local.y+=(p[1]-local.y)*moveMix;
    }
    if(c.rotate!=='none')aimWorld(local,axes,target.angle,turnMix);
  }
  return {apply,report:{path:c.path,closed:guide.closed,length:guide.length,targets:poses}};
}
