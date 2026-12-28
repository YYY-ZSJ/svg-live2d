import {authoredKey} from './value-curve.mjs';
import {topologyId} from './deform-track.mjs';
import {at,invert,mul} from './geometry.mjs';
import {pathSegments} from './path-data.mjs';
import {pointOnArc,centerArc} from './path-arc.mjs';
import {sourceSpaces} from './binding-anchors.mjs';
import {restBoneFrames,weightedMatrix} from './skeleton.mjs';
import {axisVectorInverse} from './skeleton-transform.mjs';
import {activeLayers} from './motion-layers.mjs';

const towards=(p,q,v)=>p.map((n,i)=>n+(q[i]-n)*v);
function appendArc(vertices,arc){
  const n=Math.ceil(Math.abs(arc.extent)/(Math.PI/4)),step=arc.extent/n;
  const k=4/3*Math.tan(step/4);
  function handle(t,direction){
    const a=arc.start+t*arc.extent,x=-arc.rx*Math.sin(a),y=arc.ry*Math.cos(a),p=pointOnArc(arc,t);
    return [p[0]+direction*k*(arc.c*x-arc.s*y),p[1]+direction*k*(arc.s*x+arc.c*y)];
  }
  for(let i=0;i<n;i++)vertices.push(handle(i/n,1),handle((i+1)/n,-1),pointOnArc(arc,(i+1)/n));
}

export function loopGuide([x,y,w,h]){
  const arc={cx:x+w/2,cy:y+h/2,rx:w/3,ry:h/3,c:1,s:0,start:-Math.PI/2,extent:2*Math.PI};
  const vertices=[pointOnArc(arc,0)];
  appendArc(vertices,arc);
  vertices.pop();
  vertices.unshift(vertices.pop());
  return {vertices,curve:'cubic',closed:true,endHandles:true};
}

// Detach a copy in rest SVG coordinates. A closed guide uses the implicit last straight edge.
export function guideFromPath(model,node){
  if(node?.[0]!=='path')throw Error('请先选择源 SVG 路径');
  const {local}=sourceSpaces(model.source.svg).get(node[1].id);
  const parts=pathSegments(node[1].d);
  if(parts.length<2||parts.slice(1).some(s=>s.type==='M')||parts.slice(0,-1).some(s=>s.type==='Z'))
    throw Error('导向需要一条连续路径');
  const vertices=[parts[0].end];
  for(const part of parts.slice(1)){
    if(part.type==='Z')continue;
    const {from,c1,c2,q,end}=part,arc=part.arc&&centerArc(part);
    if(arc)appendArc(vertices,arc);
    else if(c1)vertices.push(c1,c2,end);
    else if(q)vertices.push(towards(from,q,2/3),towards(end,q,2/3),end);
    else vertices.push(towards(from,end,1/3),towards(from,end,2/3),end);
  }
  return {vertices:vertices.map(p=>at(local,p)),curve:'cubic',closed:parts.at(-1).type==='Z'};
}

function displacement(model,report,row,vector,display){
  if(!row)return vector;
  const bind=restBoneFrames(model.rig.bones).world,world=display?report.bones:report.solvedBones??report.bones;
  const delta=new Map(Object.keys(row).map(id=>[id,mul(world[id],invert(bind.get(id)))]));
  const m=weightedMatrix(row,delta);
  if(Math.abs(m[0]*m[3]-m[1]*m[2])<1e-9)throw Error('控制点在当前姿态压平，无法换算，请先换一个时刻');
  return axisVectorInverse(m,...vector);
}

export function guideKey(model,c,report,time,i,vector){
  const {animation}=model;
  const isPath=r=>r.kind==='path'&&r.target===c.id;
  for(const layer of activeLayers(animation,time)){
    const clip=animation.clips.find(a=>a.id===layer.clip);
    if(layer.weight>0&&clip.propertyTracks?.some(isPath))throw Error('当前有路径动画层，请在属性帧面板编辑对应片段');
  }
  const row=animation.propertyTracks?.find(isPath);
  const value=structuredClone(report.properties.constraints[c.id]?.offsets??c.guide.vertices.map(()=>[0,0]));
  const [dx,dy]=displacement(model,report,c.guide.weights?.[i],vector,c.space==='display');
  value[i][0]+=dx;value[i][1]+=dy;
  if(row){
    const key=authoredKey(row.keys,time,row.timePrecision);
    return {op:'property-key',id:row.id,time,value,curve:key?.[2]};
  }
  let id='path-'+c.id;
  while(animation.propertyTracks?.some(r=>r.id===id))id+='-';
  return {op:'property-set',id,value:{kind:'path',target:c.id,channel:'offsets',keys:[[time,value]]}};
}

export function guideCommand(model,value){
  const current=model.rig.constraints?.find(c=>c.id===value.id),guide=value.guide;
  const command={op:'constraint.set',value};
  if(!guide||!current?.guide)return command;
  const topology=topologyId({target:value.id,mesh:guide}),commands=[command];
  for(const owner of [model.animation,...model.animation.clips??[]]){
    for(const row of owner.propertyTracks??[]){
      if(row.kind!=='path'||row.target!==value.id||row.topology===topology)continue;
      if(guide.vertices.length!==current.guide.vertices.length)throw Error('路径已有变形键，改变控制点数量前请拆分到新约束');
      commands.push({op:'property-set',id:row.id,clip:owner.id,value:{topology}});
    }
  }
  return commands.length>1?{op:'batch',commands}:command;
}
